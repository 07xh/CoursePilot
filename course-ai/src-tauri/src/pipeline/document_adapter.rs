//! Document-text adapter for the source-neutral course content contract.
//!
//! This module deliberately starts after text extraction. PDF/DOCX/PPTX extractors
//! remain replaceable upstream providers; they pass page/section text here and do
//! not need to know about RAG, notes, quizzes, or the persistence schema.

use super::content_model::{
    ContentAsset, ContentLocation, ContentModality, ContentSnapshot, ContentUnit,
    ContentUnitKind, SourceDescriptor, CONTENT_CONTRACT_VERSION,
};

/// One page (or logical page) returned by an existing document text extractor.
/// Page numbers are one-based. Use page_number=None for plain-text sources.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExtractedDocumentPage {
    pub page_number: Option<u32>,
    pub text: String,
}

/// Import UTF-8 plain text or Markdown without an external runtime.
/// Physical page numbers are not invented for unpaginated files.
pub fn import_text_file(
    path: &std::path::Path,
    asset_id: &str,
    course_id: &str,
    title: &str,
) -> Result<ContentSnapshot, String> {
    use std::io::Read;
    const MAX_BYTES: u64 = 16 * 1024 * 1024;
    let extension = path.extension().and_then(|ext| ext.to_str())
        .unwrap_or_default().to_ascii_lowercase();
    let adapter = match extension.as_str() {
        "txt" => "text",
        "md" | "markdown" => "markdown",
        _ => return Err("unsupported text file extension".into()),
    };
    let file = std::fs::File::open(path).map_err(|err| err.to_string())?;
    if !file.metadata().map_err(|err| err.to_string())?.is_file() {
        return Err("document must be a regular file".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(|err| err.to_string())?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("text document exceeds 16 MiB".into());
    }
    let text = String::from_utf8(bytes).map_err(|_| "document must be UTF-8".to_owned())?;
    let text = text.trim_start_matches('\u{feff}').to_owned();
    let snapshot = document_pages_to_snapshot(
        asset_id, course_id, title, adapter, None,
        &[ExtractedDocumentPage { page_number: None, text }],
    )?;
    if snapshot.units.is_empty() {
        return Err("document contains no searchable text".into());
    }
    Ok(snapshot)
}

/// Normalize extracted document pages into the shared content contract.
///
/// - Preserves source adapter and canonical URI.
/// - Preserves page numbers as provenance.
/// - Splits text into paragraph units, keeping Markdown heading hierarchy.
/// - Generates deterministic unit IDs so retries do not create new identities.
/// - Does not persist data or call an LLM.
pub fn document_pages_to_snapshot(
    asset_id: &str,
    course_id: &str,
    title: &str,
    source_adapter: &str,
    canonical_uri: Option<&str>,
    pages: &[ExtractedDocumentPage],
) -> Result<ContentSnapshot, String> {
    let asset = ContentAsset {
        schema_version: CONTENT_CONTRACT_VERSION,
        asset_id: asset_id.trim().to_owned(),
        course_id: course_id.trim().to_owned(),
        title: title.trim().to_owned(),
        modality: ContentModality::Document,
        source: SourceDescriptor {
            adapter: source_adapter.trim().to_ascii_lowercase(),
            external_id: None,
            canonical_uri: canonical_uri.map(str::to_owned),
        },
        // The extractor does not provide a verified content hash. Never synthesize one.
        content_hash: None,
    };
    asset.validate().map_err(str::to_owned)?;

    let mut units = Vec::new();
    let mut seen_unit_ids = std::collections::HashSet::new();
    let mut seen_pages = std::collections::HashSet::new();

    for (page_index, page) in pages.iter().enumerate() {
        if page.page_number == Some(0) {
            return Err("document page numbers are one-based".to_owned());
        }
        if let Some(number) = page.page_number {
            if !seen_pages.insert(number) {
                return Err("duplicate document page number".into());
            }
        }
        let mut section_path: Vec<String> = Vec::new();
        let mut paragraph = Vec::new();
        let mut paragraph_index = 0_u64;

        let flush = |paragraph: &mut Vec<String>,
                     paragraph_index: &mut u64,
                     section_path: &[String],
                     units: &mut Vec<ContentUnit>,
                     seen: &mut std::collections::HashSet<String>|
         -> Result<(), String> {
            let text = paragraph.join("\n").trim().to_owned();
            paragraph.clear();
            if text.is_empty() {
                return Ok(());
            }

            let page_label = page.page_number
                .map(|number| number.to_string())
                .unwrap_or_else(|| format!("text-{}", page_index + 1));
            let unit_id = format!(
                "document:{}:page:{}:paragraph:{}",
                asset_id.trim(),
                page_label,
                *paragraph_index
            );
            *paragraph_index += 1;
            if !seen.insert(unit_id.clone()) {
                return Err("duplicate normalized document unit id".to_owned());
            }

            let unit = ContentUnit {
                unit_id,
                asset_id: asset.asset_id.clone(),
                ordinal: units.len() as u64,
                kind: ContentUnitKind::DocumentText,
                text,
                language: None,
                location: ContentLocation {
                    time: None,
                    page_number: page.page_number,
                    section_path: section_path.to_vec(),
                },
            };
            unit.validate().map_err(str::to_owned)?;
            units.push(unit);
            Ok(())
        };

        for raw_line in page.text.lines() {
            let line = raw_line.trim();
            if line.is_empty() {
                flush(
                    &mut paragraph,
                    &mut paragraph_index,
                    &section_path,
                    &mut units,
                    &mut seen_unit_ids,
                )?;
                continue;
            }

            if let Some((level, heading)) = markdown_heading(line) {
                flush(
                    &mut paragraph,
                    &mut paragraph_index,
                    &section_path,
                    &mut units,
                    &mut seen_unit_ids,
                )?;
                section_path.truncate(level.saturating_sub(1));
                section_path.push(heading);
            } else {
                paragraph.push(line.to_owned());
            }
        }

        flush(
            &mut paragraph,
            &mut paragraph_index,
            &section_path,
            &mut units,
            &mut seen_unit_ids,
        )?;
    }

    let snapshot = ContentSnapshot { asset, units };
    snapshot.validate().map_err(str::to_owned)?;
    Ok(snapshot)
}

/// Recognize Markdown headings only; ordinary numbered prose is not reclassified.
fn markdown_heading(line: &str) -> Option<(usize, String)> {
    let trimmed = line.trim_start();
    let level = trimmed.chars().take_while(|character| *character == '#').count();
    if level == 0 || level > 6 {
        return None;
    }
    if !trimmed[level..].starts_with(char::is_whitespace) {
        return None;
    }
    let heading = trimmed[level..].trim();
    if heading.is_empty() {
        return None;
    }
    Some((level, heading.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn document_pages_preserve_page_and_heading_provenance() {
        let snapshot = document_pages_to_snapshot(
            "asset-1",
            "course-1",
            " Calculus Notes ",
            " PDF ",
            Some("file:///notes.pdf"),
            &[
                ExtractedDocumentPage {
                    page_number: Some(1),
                    text: "# Chapter 1\n\nDefinition of a limit.\nSecond line.".into(),
                },
                ExtractedDocumentPage {
                    page_number: Some(2),
                    text: "## Continuity\n\nA function is continuous at a point.".into(),
                },
            ],
        )
        .unwrap();

        assert_eq!(snapshot.asset.modality, ContentModality::Document);
        assert_eq!(snapshot.asset.source.adapter, "pdf");
        assert_eq!(snapshot.units.len(), 2);
        assert_eq!(snapshot.units[0].location.page_number, Some(1));
        assert_eq!(snapshot.units[0].location.section_path, vec!["Chapter 1"]);
        assert_eq!(
            snapshot.units[0].text,
            "Definition of a limit.\nSecond line."
        );
        assert_eq!(snapshot.units[1].location.page_number, Some(2));
        assert_eq!(
            snapshot.units[1].location.section_path,
            vec!["Continuity"]
        );
    }

    #[test]
    fn document_unit_ids_are_deterministic_and_blank_pages_are_ignored() {
        let pages = vec![
            ExtractedDocumentPage {
                page_number: Some(1),
                text: "   \n".into(),
            },
            ExtractedDocumentPage {
                page_number: Some(2),
                text: "First paragraph.\n\nSecond paragraph.".into(),
            },
        ];
        let first = document_pages_to_snapshot(
            "asset-2", "course-1", "Handout", "pdf", None, &pages,
        ).unwrap();
        let second = document_pages_to_snapshot(
            "asset-2", "course-1", "Handout", "pdf", None, &pages,
        ).unwrap();

        assert_eq!(first.units.len(), 2);
        assert_eq!(first.units[0].unit_id, second.units[0].unit_id);
        assert_eq!(first.units[1].unit_id, second.units[1].unit_id);
        assert_eq!(first.units[0].location.page_number, Some(2));
    }

    #[test]
    fn document_adapter_rejects_invalid_page_numbers_and_empty_identity() {
        let invalid_page = [ExtractedDocumentPage {
            page_number: Some(0),
            text: "Content".into(),
        }];
        assert!(document_pages_to_snapshot(
            "asset-3", "course-1", "Handout", "pdf", None, &invalid_page,
        ).is_err());

        let empty_id = document_pages_to_snapshot(
            " ", "course-1", "Handout", "pdf", None, &[],
        );
        assert!(empty_id.is_err());
    }

    #[test]
    fn imports_real_markdown_file_and_preserves_heading() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("lecture.md");
        std::fs::write(&path, "# Limits\n\nA limit describes approaching a value.").unwrap();
        let snapshot = import_text_file(&path, "doc", "course", "Lecture").unwrap();
        let hits = super::super::content_retrieval::search_snapshot(&snapshot, "limit", 5).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].evidence.location.section_path, vec!["Limits"]);
        assert_eq!(hits[0].evidence.location.page_number, None);
    }

    #[test]
    fn duplicate_blank_pages_are_rejected_and_hashtags_are_preserved() {
        let duplicate = [
            ExtractedDocumentPage { page_number: Some(1), text: String::new() },
            ExtractedDocumentPage { page_number: Some(1), text: "Body".into() },
        ];
        assert!(document_pages_to_snapshot("a", "c", "Title", "pdf", None, &duplicate).is_err());
        let snapshot = document_pages_to_snapshot(
            "a", "c", "Title", "markdown", None,
            &[ExtractedDocumentPage { page_number: None, text: "#hashtag".into() }],
        ).unwrap();
        assert_eq!(snapshot.units[0].text, "#hashtag");
    }

    #[test]
    fn deeper_heading_replaces_only_its_own_level() {
        let snapshot = document_pages_to_snapshot(
            "asset-4",
            "course-1",
            "Outline",
            "markdown",
            None,
            &[ExtractedDocumentPage {
                page_number: None,
                text: "# Unit 1\n## Topic A\n### Detail\n\nBody\n## Topic B\n\nNext".into(),
            }],
        ).unwrap();

        assert_eq!(
            snapshot.units[0].location.section_path,
            vec!["Unit 1", "Topic A", "Detail"]
        );
        assert_eq!(
            snapshot.units[1].location.section_path,
            vec!["Unit 1", "Topic B"]
        );
    }
}
