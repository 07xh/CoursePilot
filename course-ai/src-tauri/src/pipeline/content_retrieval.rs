//! Source-neutral retrieval over validated content snapshots.
//!
//! This is the reusable retrieval primitive for documents and other non-video assets.
//! It uses the same Chinese-aware term tokenizer and IDF scorer as video RAG, while
//! returning citation-safe evidence pointers rather than video-only timestamps.

use super::content_model::{
    ContentSnapshot, ContentUnitKind, EvidenceRef,
};
use super::search_terms::{query_terms, TermWeights};

/// A ranked match with a verifiable pointer to its original source unit.
#[derive(Debug, Clone, PartialEq)]
pub struct ContentMatch {
    pub score: f64,
    pub evidence: EvidenceRef,
    pub title: String,
    pub source_adapter: String,
    pub kind: ContentUnitKind,
    pub text: String,
}

/// Search all text-bearing units in a snapshot.
///
/// Each unit is treated as one retrieval document for IDF purposes. Empty queries and
/// invalid snapshots return no results / an error respectively. Ties are stable:
/// source order (ordinal) then unit ID, so repeated runs are deterministic.
pub fn search_snapshot(
    snapshot: &ContentSnapshot,
    query: &str,
    limit: usize,
) -> Result<Vec<ContentMatch>, String> {
    snapshot.validate().map_err(str::to_owned)?;
    let terms = query_terms(query);
    if terms.is_empty() || limit == 0 {
        return Ok(Vec::new());
    }

    let searchable: Vec<_> = snapshot
        .units
        .iter()
        .filter(|unit| {
            matches!(
                unit.kind,
                ContentUnitKind::Transcript
                    | ContentUnitKind::Subtitle
                    | ContentUnitKind::SlideText
                    | ContentUnitKind::DocumentText
                    | ContentUnitKind::Note
                    | ContentUnitKind::Question
            )
        })
        .collect();

    let mut builder = TermWeights::builder(terms);
    for unit in &searchable {
        builder.add_document([unit.text.as_str()]);
    }
    let weights = builder.finish();

    let mut matches: Vec<ContentMatch> = searchable
        .into_iter()
        .filter_map(|unit| {
            let score = weights.score(&unit.text);
            if score <= 0.0 {
                return None;
            }
            let evidence = snapshot.evidence_for_unit(&unit.unit_id).ok()?;
            Some(ContentMatch {
                score,
                evidence,
                title: snapshot.asset.title.clone(),
                source_adapter: snapshot.asset.source.adapter.clone(),
                kind: unit.kind,
                text: unit.text.clone(),
            })
        })
        .collect();

    matches.sort_by(|left, right| {
        right
            .score
            .total_cmp(&left.score)
            .then_with(|| {
                let left_unit = snapshot.units.iter().find(|u| u.unit_id == left.evidence.unit_id);
                let right_unit = snapshot.units.iter().find(|u| u.unit_id == right.evidence.unit_id);
                left_unit
                    .map(|unit| unit.ordinal)
                    .cmp(&right_unit.map(|unit| unit.ordinal))
            })
            .then_with(|| left.evidence.unit_id.cmp(&right.evidence.unit_id))
    });
    matches.truncate(limit);
    Ok(matches)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pipeline::content_model::{
        ContentAsset, ContentLocation, ContentModality, ContentUnit, SourceDescriptor,
        CONTENT_CONTRACT_VERSION,
    };

    fn document_snapshot() -> ContentSnapshot {
        ContentSnapshot {
            asset: ContentAsset {
                schema_version: CONTENT_CONTRACT_VERSION,
                asset_id: "document-1".into(),
                course_id: "course-1".into(),
                title: "高等数学讲义".into(),
                modality: ContentModality::Document,
                source: SourceDescriptor {
                    adapter: "pdf".into(),
                    external_id: None,
                    canonical_uri: Some("file:///calculus.pdf".into()),
                },
                content_hash: None,
            },
            units: vec![
                ContentUnit {
                    unit_id: "document:document-1:page:1:paragraph:0".into(),
                    asset_id: "document-1".into(),
                    ordinal: 0,
                    kind: ContentUnitKind::DocumentText,
                    text: "函数在某点连续的定义".into(),
                    language: Some("zh-CN".into()),
                    location: ContentLocation {
                        time: None,
                        page_number: Some(1),
                        section_path: vec!["第一章".into(), "连续性".into()],
                    },
                },
                ContentUnit {
                    unit_id: "document:document-1:page:2:paragraph:0".into(),
                    asset_id: "document-1".into(),
                    ordinal: 1,
                    kind: ContentUnitKind::DocumentText,
                    text: "导数的几何意义与切线斜率".into(),
                    language: Some("zh-CN".into()),
                    location: ContentLocation {
                        time: None,
                        page_number: Some(2),
                        section_path: vec!["第二章".into(), "导数".into()],
                    },
                },
                ContentUnit {
                    unit_id: "document:document-1:page:3:paragraph:0".into(),
                    asset_id: "document-1".into(),
                    ordinal: 2,
                    kind: ContentUnitKind::DocumentText,
                    text: "连续函数在闭区间上有界".into(),
                    language: Some("zh-CN".into()),
                    location: ContentLocation {
                        time: None,
                        page_number: Some(3),
                        section_path: vec!["第一章".into(), "连续性".into()],
                    },
                },
            ],
        }
    }

    #[test]
    fn document_search_returns_page_and_section_evidence() {
        let snapshot = document_snapshot();
        let hits = search_snapshot(&snapshot, "连续函数", 5).unwrap();

        assert_eq!(hits.len(), 2);
        assert!(hits[0].score >= hits[1].score);
        assert_eq!(hits[0].evidence.location.page_number, Some(3));
        assert_eq!(
            hits[0].evidence.location.section_path,
            vec!["第一章", "连续性"]
        );
        assert_eq!(hits[0].title, "高等数学讲义");
        assert_eq!(hits[0].source_adapter, "pdf");
        assert_eq!(hits[0].kind, ContentUnitKind::DocumentText);
    }

    #[test]
    fn document_search_is_deterministic_and_respects_limit() {
        let snapshot = document_snapshot();
        let first = search_snapshot(&snapshot, "导数", 1).unwrap();
        let second = search_snapshot(&snapshot, "导数", 1).unwrap();

        assert_eq!(first, second);
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].evidence.location.page_number, Some(2));
    }

    #[test]
    fn document_search_returns_no_false_citations_for_empty_or_unmatched_query() {
        let snapshot = document_snapshot();
        assert!(search_snapshot(&snapshot, "", 5).unwrap().is_empty());
        assert!(search_snapshot(&snapshot, "量子纠缠", 5).unwrap().is_empty());
        assert!(search_snapshot(&snapshot, "连续函数", 0).unwrap().is_empty());
    }

    #[test]
    fn evidence_can_be_resolved_back_to_the_exact_source_unit() {
        let snapshot = document_snapshot();
        let hit = search_snapshot(&snapshot, "导数", 1).unwrap().remove(0);
        let unit = snapshot.resolve_evidence(&hit.evidence).unwrap();

        assert_eq!(unit.text, "导数的几何意义与切线斜率");
        assert_eq!(unit.location.page_number, Some(2));
    }
}
