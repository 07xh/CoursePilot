//! Source-neutral content contracts shared by media, documents, and course evidence.
//!
//! This is a versioned boundary, not a replacement for the existing Video/transcripts
//! tables. Adapters may normalize into these types incrementally; persistence and pipeline
//! routing remain owned by their existing modules until a later migration is validated.

use serde::{Deserialize, Serialize};

pub const CONTENT_CONTRACT_VERSION: u16 = 1;

/// Broad processing modality. A source adapter describes where content came from;
/// modality describes which processors can reasonably operate on it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContentModality {
    Video,
    Audio,
    Document,
    Text,
    Mixed,
}

/// Normalized source identity. `adapter` is a stable lower-case provider/adapter key
/// (for example `bilibili`, `youtube`, `local_file`, or `pdf`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SourceDescriptor {
    pub adapter: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub external_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canonical_uri: Option<String>,
}

/// Location within the original source. Time and page coordinates are independent:
/// a video slide can carry both, while a PDF page normally carries only page_number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct ContentLocation {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<TimeRange>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub page_number: Option<u32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub section_path: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TimeRange {
    pub start_ms: i64,
    pub end_ms: i64,
}

impl ContentLocation {
    pub fn validate(&self) -> Result<(), &'static str> {
        if let Some(time) = self.time {
            if time.start_ms < 0 || time.end_ms < time.start_ms {
                return Err("invalid time range");
            }
        }
        if self.page_number == Some(0) {
            return Err("page numbers are one-based");
        }
        if self.section_path.iter().any(|part| part.trim().is_empty()) {
            return Err("section path entries must not be empty");
        }
        Ok(())
    }
}

/// Canonical course material identity and source metadata.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContentAsset {
    pub schema_version: u16,
    pub asset_id: String,
    pub course_id: String,
    pub title: String,
    pub modality: ContentModality,
    pub source: SourceDescriptor,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_hash: Option<String>,
}

impl ContentAsset {
    pub fn validate(&self) -> Result<(), &'static str> {
        if self.schema_version != CONTENT_CONTRACT_VERSION {
            return Err("unsupported content contract version");
        }
        if self.asset_id.trim().is_empty() || self.course_id.trim().is_empty() {
            return Err("asset_id and course_id are required");
        }
        if self.title.trim().is_empty() || self.source.adapter.trim().is_empty() {
            return Err("title and source adapter are required");
        }
        Ok(())
    }
}

/// Normalized text-bearing unit consumed by search, RAG, notes, and study generation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContentUnitKind {
    Transcript,
    Subtitle,
    SlideText,
    DocumentText,
    Note,
    Question,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContentUnit {
    pub unit_id: String,
    pub asset_id: String,
    pub ordinal: u64,
    pub kind: ContentUnitKind,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(default)]
    pub location: ContentLocation,
}

impl ContentUnit {
    pub fn validate(&self) -> Result<(), &'static str> {
        if self.unit_id.trim().is_empty() || self.asset_id.trim().is_empty() {
            return Err("unit_id and asset_id are required");
        }
        if self.text.trim().is_empty() {
            return Err("content unit text must not be empty");
        }
        self.location.validate()
    }
}

/// Citation-safe pointer from a generated answer back to a normalized source unit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvidenceRef {
    pub asset_id: String,
    pub unit_id: String,
    #[serde(default)]
    pub location: ContentLocation,
}

impl EvidenceRef {
    pub fn validate(&self) -> Result<(), &'static str> {
        if self.asset_id.trim().is_empty() || self.unit_id.trim().is_empty() {
            return Err("evidence asset_id and unit_id are required");
        }
        self.location.validate()
    }
}

/// A complete, validated in-memory view of one source asset and its normalized units.
/// This is not a persistence model; adapters can build it from existing tables without
/// duplicating stored data.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContentSnapshot {
    pub asset: ContentAsset,
    pub units: Vec<ContentUnit>,
}

impl ContentSnapshot {
    pub fn validate(&self) -> Result<(), &'static str> {
        self.asset.validate()?;
        let mut unit_ids = std::collections::HashSet::with_capacity(self.units.len());
        for unit in &self.units {
            unit.validate()?;
            if unit.asset_id != self.asset.asset_id {
                return Err("content unit belongs to a different asset");
            }
            if !unit_ids.insert(unit.unit_id.as_str()) {
                return Err("duplicate content unit id");
            }
        }
        Ok(())
    }

    /// Create a citation only from a unit that exists in this validated snapshot.
    pub fn evidence_for_unit(&self, unit_id: &str) -> Result<EvidenceRef, &'static str> {
        let unit = self
            .units
            .iter()
            .find(|unit| unit.unit_id == unit_id)
            .ok_or("content unit not found")?;
        Ok(EvidenceRef {
            asset_id: self.asset.asset_id.clone(),
            unit_id: unit.unit_id.clone(),
            location: unit.location.clone(),
        })
    }

    /// Resolve an evidence pointer and reject altered or mismatched provenance.
    pub fn resolve_evidence(&self, evidence: &EvidenceRef) -> Result<&ContentUnit, &'static str> {
        evidence.validate()?;
        if evidence.asset_id != self.asset.asset_id {
            return Err("evidence belongs to a different asset");
        }
        let unit = self
            .units
            .iter()
            .find(|unit| unit.unit_id == evidence.unit_id)
            .ok_or("evidence unit not found")?;
        if evidence.location != unit.location {
            return Err("evidence location does not match source unit");
        }
        Ok(unit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_asset_round_trips_with_stable_snake_case_fields() {
        let asset = ContentAsset {
            schema_version: CONTENT_CONTRACT_VERSION,
            asset_id: "asset-1".into(),
            course_id: "course-1".into(),
            title: "Calculus lecture".into(),
            modality: ContentModality::Video,
            source: SourceDescriptor {
                adapter: "bilibili".into(),
                external_id: Some("BV1xx411c7mD".into()),
                canonical_uri: Some("https://www.bilibili.com/video/BV1xx411c7mD".into()),
            },
            content_hash: None,
        };
        asset.validate().unwrap();
        let json = serde_json::to_string(&asset).unwrap();
        assert!(json.contains("\"schema_version\":1"));
        assert!(json.contains("\"modality\":\"video\""));
        assert_eq!(serde_json::from_str::<ContentAsset>(&json).unwrap(), asset);
    }

    #[test]
    fn content_locations_reject_invalid_ranges_and_zero_page_numbers() {
        assert!(ContentLocation {
            time: Some(TimeRange { start_ms: 20, end_ms: 10 }),
            ..Default::default()
        }.validate().is_err());
        assert!(ContentLocation {
            page_number: Some(0),
            ..Default::default()
        }.validate().is_err());
        assert!(ContentLocation {
            time: Some(TimeRange { start_ms: 0, end_ms: 1000 }),
            page_number: Some(2),
            section_path: vec!["Chapter 1".into()],
        }.validate().is_ok());
    }

    #[test]
    fn evidence_pointer_keeps_time_and_page_provenance() {
        let evidence = EvidenceRef {
            asset_id: "asset-1".into(),
            unit_id: "unit-9".into(),
            location: ContentLocation {
                time: Some(TimeRange { start_ms: 12_000, end_ms: 18_000 }),
                page_number: Some(4),
                section_path: vec!["Limits".into(), "Continuity".into()],
            },
        };
        evidence.validate().unwrap();
        let json = serde_json::to_value(&evidence).unwrap();
        assert_eq!(json["location"]["time"]["start_ms"], 12_000);
        assert_eq!(json["location"]["page_number"], 4);
    }

    #[test]
    fn content_units_reject_empty_text_and_bad_provenance() {
        let mut unit = ContentUnit {
            unit_id: "unit-1".into(),
            asset_id: "asset-1".into(),
            ordinal: 0,
            kind: ContentUnitKind::Transcript,
            text: "A transcript segment".into(),
            language: Some("zh-CN".into()),
            location: ContentLocation::default(),
        };
        assert!(unit.validate().is_ok());
        unit.text.clear();
        assert!(unit.validate().is_err());
    }

    #[test]
    fn snapshot_resolves_only_exact_source_evidence() {
        let asset = ContentAsset {
            schema_version: CONTENT_CONTRACT_VERSION,
            asset_id: "asset-1".into(),
            course_id: "course-1".into(),
            title: "Lecture".into(),
            modality: ContentModality::Video,
            source: SourceDescriptor {
                adapter: "local_file".into(),
                external_id: None,
                canonical_uri: None,
            },
            content_hash: None,
        };
        let unit = ContentUnit {
            unit_id: "unit-1".into(),
            asset_id: "asset-1".into(),
            ordinal: 0,
            kind: ContentUnitKind::Transcript,
            text: "A source-backed statement".into(),
            language: Some("en".into()),
            location: ContentLocation {
                time: Some(TimeRange { start_ms: 1_000, end_ms: 2_000 }),
                ..Default::default()
            },
        };
        let snapshot = ContentSnapshot { asset, units: vec![unit] };
        snapshot.validate().unwrap();

        let evidence = snapshot.evidence_for_unit("unit-1").unwrap();
        assert_eq!(snapshot.resolve_evidence(&evidence).unwrap().text, "A source-backed statement");

        let mut forged = evidence.clone();
        forged.location.time = Some(TimeRange { start_ms: 9_000, end_ms: 10_000 });
        assert_eq!(
            snapshot.resolve_evidence(&forged),
            Err("evidence location does not match source unit")
        );
        assert_eq!(
            snapshot.evidence_for_unit("missing"),
            Err("content unit not found")
        );
    }

    #[test]
    fn snapshot_rejects_foreign_assets_and_duplicate_unit_ids() {
        let asset = ContentAsset {
            schema_version: CONTENT_CONTRACT_VERSION,
            asset_id: "asset-1".into(),
            course_id: "course-1".into(),
            title: "Lecture".into(),
            modality: ContentModality::Video,
            source: SourceDescriptor { adapter: "local_file".into(), external_id: None, canonical_uri: None },
            content_hash: None,
        };
        let unit = ContentUnit {
            unit_id: "unit-1".into(),
            asset_id: "another-asset".into(),
            ordinal: 0,
            kind: ContentUnitKind::Transcript,
            text: "Text".into(),
            language: None,
            location: ContentLocation::default(),
        };
        let foreign = ContentSnapshot { asset: asset.clone(), units: vec![unit.clone()] };
        assert_eq!(foreign.validate(), Err("content unit belongs to a different asset"));

        let mut duplicate = unit;
        duplicate.asset_id = "asset-1".into();
        let repeated = ContentSnapshot { asset, units: vec![duplicate.clone(), duplicate] };
        assert_eq!(repeated.validate(), Err("duplicate content unit id"));
    }

    #[test]
    fn unsupported_contract_versions_are_rejected() {
        let asset = ContentAsset {
            schema_version: 99,
            asset_id: "asset-1".into(),
            course_id: "course-1".into(),
            title: "Notes".into(),
            modality: ContentModality::Document,
            source: SourceDescriptor { adapter: "pdf".into(), external_id: None, canonical_uri: None },
            content_hash: None,
        };
        assert_eq!(asset.validate(), Err("unsupported content contract version"));
    }
}
