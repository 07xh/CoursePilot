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

/// Search one or more source snapshots with one shared corpus-wide IDF model.
///
/// A unit is one retrieval document. When several course assets are supplied, term
/// rarity is calculated across all of them, not independently per file. The source
/// order supplied by the caller is the deterministic tie-break after relevance.
pub fn search_snapshots(
    snapshots: &[ContentSnapshot],
    query: &str,
    limit: usize,
) -> Result<Vec<ContentMatch>, String> {
    for snapshot in snapshots {
        snapshot.validate().map_err(str::to_owned)?;
    }
    let terms = query_terms(query);
    if terms.is_empty() || limit == 0 || snapshots.is_empty() {
        return Ok(Vec::new());
    }

    let searchable: Vec<_> = snapshots
        .iter()
        .enumerate()
        .flat_map(|(source_index, snapshot)| {
            snapshot.units.iter().filter_map(move |unit| {
                matches!(
                    unit.kind,
                    ContentUnitKind::Transcript
                        | ContentUnitKind::Subtitle
                        | ContentUnitKind::SlideText
                        | ContentUnitKind::DocumentText
                        | ContentUnitKind::Note
                        | ContentUnitKind::Question
                )
                .then_some((source_index, snapshot, unit))
            })
        })
        .collect();

    let mut builder = TermWeights::builder(terms);
    for (_, _, unit) in &searchable {
        builder.add_document([unit.text.as_str()]);
    }
    let weights = builder.finish();

    let mut matches: Vec<(usize, u64, ContentMatch)> = searchable
        .into_iter()
        .filter_map(|(source_index, snapshot, unit)| {
            let score = weights.score(&unit.text);
            if score <= 0.0 {
                return None;
            }
            let evidence = snapshot.evidence_for_unit(&unit.unit_id).ok()?;
            Some((
                source_index,
                unit.ordinal,
                ContentMatch {
                    score,
                    evidence,
                    title: snapshot.asset.title.clone(),
                    source_adapter: snapshot.asset.source.adapter.clone(),
                    kind: unit.kind,
                    text: unit.text.clone(),
                },
            ))
        })
        .collect();

    matches.sort_by(|left, right| {
        right
            .2
            .score
            .total_cmp(&left.2.score)
            .then_with(|| left.0.cmp(&right.0))
            .then_with(|| left.1.cmp(&right.1))
            .then_with(|| left.2.evidence.unit_id.cmp(&right.2.evidence.unit_id))
    });
    matches.truncate(limit);
    Ok(matches.into_iter().map(|(_, _, hit)| hit).collect())
}

/// Convenience wrapper for a single source. Course-level callers should prefer
/// search_snapshots so IDF reflects the complete set of materials.
pub fn search_snapshot(
    snapshot: &ContentSnapshot,
    query: &str,
    limit: usize,
) -> Result<Vec<ContentMatch>, String> {
    search_snapshots(std::slice::from_ref(snapshot), query, limit)
}

/// Normalize extracted document pages and search them together with existing course assets.
/// The caller retains responsibility for extraction and persistence.
pub fn search_course_with_document(
    existing: &[ContentSnapshot],
    asset_id: &str,
    course_id: &str,
    title: &str,
    source_adapter: &str,
    canonical_uri: Option<&str>,
    pages: &[super::document_adapter::ExtractedDocumentPage],
    query: &str,
    limit: usize,
) -> Result<Vec<ContentMatch>, String> {
    let document = super::document_adapter::document_pages_to_snapshot(
        asset_id, course_id, title, source_adapter, canonical_uri, pages,
    )?;
    if existing.iter().any(|source| source.asset.course_id != document.asset.course_id) {
        return Err("course retrieval cannot mix different courses".into());
    }
    if existing.iter().any(|source| source.asset.asset_id == document.asset.asset_id) {
        return Err("duplicate document asset in course retrieval".into());
    }
    let mut sources = existing.to_vec();
    sources.push(document);
    search_snapshots(&sources, query, limit)
}

#[cfg(test)]
mod document_integration_tests {
    use super::*;
    use super::super::document_adapter::ExtractedDocumentPage;

    #[test]
    fn extracted_pages_are_searchable_with_original_page_evidence() {
        let pages = [ExtractedDocumentPage {
            page_number: Some(7),
            text: "# Derivatives\n\nThe derivative describes slope.".into(),
        }];
        let hits = search_course_with_document(
            &[], "doc-7", "course-1", "Lecture", "pdf", None, &pages, "derivative", 5,
        ).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].evidence.location.page_number, Some(7));
        assert_eq!(hits[0].evidence.location.section_path, vec!["Derivatives"]);
        assert_eq!(hits[0].evidence.asset_id, "doc-7");
    }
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

    fn corpus_snapshot(asset_id: &str, title: &str, texts: &[&str]) -> ContentSnapshot {
        let mut snapshot = document_snapshot();
        snapshot.asset.asset_id = asset_id.into();
        snapshot.asset.title = title.into();
        snapshot.units = texts
            .iter()
            .enumerate()
            .map(|(index, text)| ContentUnit {
                unit_id: format!("{asset_id}:unit:{index}"),
                asset_id: asset_id.into(),
                ordinal: index as u64,
                kind: ContentUnitKind::DocumentText,
                text: (*text).into(),
                language: Some("en".into()),
                location: ContentLocation {
                    time: None,
                    page_number: Some(index as u32 + 1),
                    section_path: Vec::new(),
                },
            })
            .collect();
        snapshot
    }

    #[test]
    fn course_search_uses_one_idf_corpus_across_all_assets() {
        let first = corpus_snapshot(
            "document-a",
            "Lecture notes",
            &["alpha appears here", "beta appears here", "beta appears again"],
        );
        let second = corpus_snapshot(
            "document-b",
            "Practice sheet",
            &["beta appears in exercises", "beta appears once more"],
        );

        let hits = search_snapshots(&[first, second], "alpha beta", 10).unwrap();
        assert_eq!(hits.len(), 5);
        let rare = hits.iter().find(|hit| hit.text.contains("alpha")).unwrap();
        let common = hits.iter().find(|hit| hit.text.contains("beta")).unwrap();
        assert!(rare.score > common.score);
        assert!(hits.iter().any(|hit| hit.title == "Practice sheet"));
        assert!(hits.iter().all(|hit| hit.evidence.asset_id.starts_with("document-")));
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
