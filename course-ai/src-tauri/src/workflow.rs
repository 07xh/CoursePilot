//! Canonical dependency graph for the course-processing workflow.
//!
//! This module is the single source of truth for persisted processing stages and
//! their prerequisites. Runtime execution remains in the existing pipeline module;
//! this graph describes when a stage is eligible to run and is independently tested.

use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StageStatus {
    Pending,
    Running,
    Done,
    Failed,
    Canceled,
}

impl StageStatus {
    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "pending" => Some(Self::Pending),
            "running" => Some(Self::Running),
            "done" => Some(Self::Done),
            "failed" => Some(Self::Failed),
            "canceled" => Some(Self::Canceled),
            _ => None,
        }
    }

    /// A canceled prerequisite is considered intentionally skipped/settled.
    /// Failed prerequisites are not satisfied and must be retried or resolved.
    pub fn satisfies_dependency(self) -> bool {
        matches!(self, Self::Done | Self::Canceled)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StageSpec {
    pub id: &'static str,
    pub dependencies: &'static [&'static str],
}

/// Ordered stage catalogue. Audio/ASR and slide extraction/OCR are independent
/// branches after crop detection; chapter generation joins both branches.
pub const PIPELINE_STAGES: &[StageSpec] = &[
    StageSpec { id: "crop", dependencies: &[] },
    StageSpec { id: "audio", dependencies: &["crop"] },
    StageSpec { id: "asr", dependencies: &["audio"] },
    StageSpec { id: "slides", dependencies: &["crop"] },
    StageSpec { id: "slides_ocr", dependencies: &["slides"] },
    StageSpec { id: "chapters", dependencies: &["asr", "slides_ocr"] },
    StageSpec { id: "summary", dependencies: &["chapters"] },
    StageSpec { id: "notes", dependencies: &["summary"] },
    StageSpec { id: "quiz", dependencies: &["notes"] },
    StageSpec { id: "mindmap", dependencies: &["quiz"] },
];

/// Stable order used by the existing processing_jobs persistence layer.
pub const STAGE_IDS: &[&str] = &[
    "crop",
    "audio",
    "asr",
    "slides",
    "slides_ocr",
    "chapters",
    "summary",
    "notes",
    "quiz",
    "mindmap",
];

/// Stable registry identity for a video-processing workflow run.
/// The same key is used by start, cancellation, and the task lifecycle registry.
pub fn video_task_id(video_id: &str) -> String {
    format!("workflow:video:{video_id}")
}

pub fn stage_spec(stage_id: &str) -> Option<&'static StageSpec> {
    PIPELINE_STAGES.iter().find(|stage| stage.id == stage_id)
}

/// Whether all prerequisites for a stage are settled. Both successful
/// completion and intentional skip/cancellation satisfy a dependency; failure,
/// running, pending, and missing prerequisites do not.
pub fn dependencies_satisfied(
    stage_id: &str,
    statuses: &HashMap<String, StageStatus>,
) -> bool {
    let Some(stage) = stage_spec(stage_id) else {
        return false;
    };
    stage.dependencies.iter().all(|dependency| {
        statuses
            .get(*dependency)
            .copied()
            .map(StageStatus::satisfies_dependency)
            .unwrap_or(false)
    })
}

/// Return pending stages whose prerequisites have all completed or been
/// intentionally canceled. A missing or failed prerequisite blocks the stage.
pub fn ready_stages(statuses: &HashMap<String, StageStatus>) -> Vec<&'static str> {
    PIPELINE_STAGES
        .iter()
        .filter(|stage| {
            matches!(statuses.get(stage.id).copied(), None | Some(StageStatus::Pending))
                && dependencies_satisfied(stage.id, statuses)
        })
        .map(|stage| stage.id)
        .collect()
}

/// Produce deterministic topological execution waves. Nodes in one wave have
/// no dependency on each other and may be run concurrently by a future scheduler.
pub fn execution_waves() -> Result<Vec<Vec<&'static str>>, &'static str> {
    let known: HashSet<&str> = PIPELINE_STAGES.iter().map(|stage| stage.id).collect();
    let mut completed = HashSet::new();
    let mut remaining = PIPELINE_STAGES.iter().collect::<Vec<_>>();
    let mut waves = Vec::new();

    for stage in PIPELINE_STAGES {
        if stage.dependencies.iter().any(|dependency| !known.contains(dependency)) {
            return Err("workflow contains an unknown dependency");
        }
    }

    while !remaining.is_empty() {
        let wave = remaining
            .iter()
            .filter(|stage| stage.dependencies.iter().all(|dependency| completed.contains(dependency)))
            .map(|stage| stage.id)
            .collect::<Vec<_>>();

        if wave.is_empty() {
            return Err("workflow contains a dependency cycle");
        }

        for stage_id in &wave {
            completed.insert(*stage_id);
        }
        remaining.retain(|stage| !completed.contains(stage.id));
        waves.push(wave);
    }

    Ok(waves)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persisted_stage_catalogue_matches_the_dependency_graph() {
        let graph_ids = PIPELINE_STAGES.iter().map(|stage| stage.id).collect::<Vec<_>>();
        assert_eq!(graph_ids, STAGE_IDS);
    }

    #[test]
    fn independent_media_branches_can_run_in_parallel() {
        assert_eq!(
            execution_waves().unwrap(),
            vec![
                vec!["crop"],
                vec!["audio", "slides"],
                vec!["asr", "slides_ocr"],
                vec!["chapters"],
                vec!["summary"],
                vec!["notes"],
                vec!["quiz"],
                vec!["mindmap"],
            ]
        );
    }

    #[test]
    fn dependency_guard_accepts_done_and_intentionally_canceled_prerequisites() {
        let mut statuses = HashMap::new();
        statuses.insert("crop".to_owned(), StageStatus::Pending);
        assert!(!dependencies_satisfied("audio", &statuses));
        statuses.insert("crop".to_owned(), StageStatus::Running);
        assert!(!dependencies_satisfied("audio", &statuses));
        statuses.insert("crop".to_owned(), StageStatus::Done);
        assert!(dependencies_satisfied("audio", &statuses));
        statuses.insert("audio".to_owned(), StageStatus::Canceled);
        assert!(dependencies_satisfied("asr", &statuses));
        statuses.insert("asr".to_owned(), StageStatus::Canceled);
        statuses.insert("slides".to_owned(), StageStatus::Done);
        statuses.insert("slides_ocr".to_owned(), StageStatus::Canceled);
        assert!(dependencies_satisfied("chapters", &statuses));
        statuses.insert("audio".to_owned(), StageStatus::Failed);
        assert!(!dependencies_satisfied("asr", &statuses));
        assert!(!dependencies_satisfied("unknown-stage", &statuses));
    }

    #[test]
    fn failed_or_missing_prerequisites_block_downstream_stages() {
        let mut statuses = HashMap::new();
        statuses.insert("crop".to_owned(), StageStatus::Done);
        statuses.insert("audio".to_owned(), StageStatus::Failed);
        statuses.insert("slides".to_owned(), StageStatus::Done);

        assert_eq!(ready_stages(&statuses), vec!["slides_ocr"]);
    }

    #[test]
    fn intentionally_canceled_optional_prerequisite_is_settled() {
        let mut statuses = HashMap::new();
        statuses.insert("crop".to_owned(), StageStatus::Done);
        statuses.insert("audio".to_owned(), StageStatus::Canceled);
        statuses.insert("slides".to_owned(), StageStatus::Done);
        statuses.insert("slides_ocr".to_owned(), StageStatus::Done);

        assert_eq!(ready_stages(&statuses), vec!["asr"]);
    }

    #[test]
    fn video_task_identity_is_stable_and_namespaced() {
        assert_eq!(video_task_id("video-1"), "workflow:video:video-1");
        assert_ne!(video_task_id("video-1"), "video-1");
        assert_ne!(video_task_id("video-1"), video_task_id("video-2"));
    }

    #[test]
    fn database_statuses_are_parsed_without_accepting_unknown_values() {
        assert_eq!(StageStatus::from_db("running"), Some(StageStatus::Running));
        assert_eq!(StageStatus::from_db("canceled"), Some(StageStatus::Canceled));
        assert_eq!(StageStatus::from_db("waiting"), None);
    }
}
