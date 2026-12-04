//! Incremental adapters from the existing video/transcript model into the
//! source-neutral content contract.
//!
//! This module is deliberately read-only: it does not migrate tables, rewrite IDs,
//! or change the current processing pipeline. It provides a tested normalization
//! boundary that later document/audio adapters can share.

use crate::commands::transcripts::TranscriptSegment;
use crate::commands::slides::SlideRow;
use crate::commands::videos::Video;

use super::content_model::{
    ContentAsset, ContentLocation, ContentModality, ContentSnapshot, ContentUnit, ContentUnitKind,
    SourceDescriptor, TimeRange, CONTENT_CONTRACT_VERSION,
};

/// Convert an existing video row into the source-neutral asset contract.
pub fn video_to_content_asset(video: &Video) -> Result<ContentAsset, String> {
    let asset = ContentAsset {
        schema_version: CONTENT_CONTRACT_VERSION,
        asset_id: video.id.clone(),
        course_id: video.course_id.clone(),
        title: video.title.clone(),
        modality: ContentModality::Video,
        source: SourceDescriptor {
            adapter: source_adapter_key(&video.source_type, video.source_uri.as_deref()),
            external_id: external_id_from_uri(video.source_uri.as_deref()),
            canonical_uri: video.source_uri.clone(),
        },
        // The legacy videos table has no canonical content hash. Do not invent one.
        content_hash: None,
    };
    asset.validate().map_err(str::to_owned)?;
    Ok(asset)
}

/// Convert transcript rows for one video into timestamped content units.
///
/// The database row ID is used in the normalized unit ID, while segment_idx remains
/// the stable ordering field. A segment from another video, negative ordinal, invalid
/// timestamp range, or blank text is rejected.
pub fn transcript_segments_to_content_units(
    video: &Video,
    segments: &[TranscriptSegment],
) -> Result<Vec<ContentUnit>, String> {
    let mut ordered = segments.iter().collect::<Vec<_>>();
    ordered.sort_by_key(|segment| (segment.start_ms, segment.segment_idx, segment.id));

    ordered
        .into_iter()
        .map(|segment| {
            if segment.video_id != video.id {
                return Err("transcript segment belongs to a different video".to_owned());
            }
            let ordinal = u64::try_from(segment.segment_idx)
                .map_err(|_| "transcript segment index must be non-negative".to_owned())?;
            let unit = ContentUnit {
                unit_id: format!("transcript:{}:{}", video.id, segment.id),
                asset_id: video.id.clone(),
                ordinal,
                kind: ContentUnitKind::Transcript,
                text: segment.text.clone(),
                language: video.subtitle_lang.clone(),
                location: ContentLocation {
                    time: Some(TimeRange {
                        start_ms: segment.start_ms,
                        end_ms: segment.end_ms,
                    }),
                    page_number: None,
                    section_path: Vec::new(),
                },
            };
            unit.validate().map_err(str::to_owned)?;
            Ok(unit)
        })
        .collect()
}

/// Convert OCR-bearing slide rows into text units while preserving the original page and
/// video timestamp. The legacy slides table uses zero-based page_no, so the normalized
/// contract stores page_no + 1. Pages without OCR text are intentionally omitted.
pub fn slide_rows_to_content_units(
    video: &Video,
    slides: &[SlideRow],
) -> Result<Vec<ContentUnit>, String> {
    let mut ordered = slides.iter().collect::<Vec<_>>();
    ordered.sort_by_key(|slide| (slide.page_no, slide.start_ms, slide.id));

    ordered
        .into_iter()
        .filter_map(|slide| {
            let text = slide.ocr_text.as_deref()?.trim();
            if text.is_empty() {
                return None;
            }
            Some((slide, text))
        })
        .map(|(slide, text)| {
            if slide.video_id != video.id {
                return Err("slide row belongs to a different video".to_owned());
            }
            // Legacy page_no is zero-based. Reject negative values before adding one:
            // -1 must not become page 0 and later underflow when deriving the ordinal.
            let page_number = u32::try_from(slide.page_no)
                .ok()
                .and_then(|page| page.checked_add(1))
                .ok_or_else(|| "slide page number must be non-negative and in range".to_owned())?;
            let unit = ContentUnit {
                unit_id: format!("slide:{}:{}", video.id, slide.id),
                asset_id: video.id.clone(),
                ordinal: u64::from(page_number - 1),
                kind: ContentUnitKind::SlideText,
                text: text.to_owned(),
                language: None,
                location: ContentLocation {
                    time: Some(TimeRange {
                        start_ms: slide.start_ms,
                        end_ms: slide.end_ms.unwrap_or(slide.start_ms),
                    }),
                    page_number: Some(page_number),
                    section_path: Vec::new(),
                },
            };
            unit.validate().map_err(str::to_owned)?;
            Ok(unit)
        })
        .collect()
}

/// Normalize one existing video and its transcript without changing persistence.
pub fn video_with_transcript_snapshot(
    video: &Video,
    segments: &[TranscriptSegment],
) -> Result<(ContentAsset, Vec<ContentUnit>), String> {
    let asset = video_to_content_asset(video)?;
    let units = transcript_segments_to_content_units(video, segments)?;
    Ok((asset, units))
}

/// Build one normalized view from the existing video, transcript, and slide OCR rows.
/// The returned snapshot can validate and resolve evidence before it is passed to a
/// retrieval or study-artifact consumer.
pub fn video_content_snapshot(
    video: &Video,
    transcripts: &[TranscriptSegment],
    slides: &[SlideRow],
) -> Result<ContentSnapshot, String> {
    let asset = video_to_content_asset(video)?;
    let mut units = transcript_segments_to_content_units(video, transcripts)?;
    units.extend(slide_rows_to_content_units(video, slides)?);
    let snapshot = ContentSnapshot { asset, units };
    snapshot.validate().map_err(str::to_owned)?;
    Ok(snapshot)
}

fn source_adapter_key(source_type: &str, source_uri: Option<&str>) -> String {
    let source_type = source_type.trim().to_ascii_lowercase();
    match source_type.as_str() {
        "bilibili" => "bilibili".to_owned(),
        "local" | "file" | "local_file" => "local_file".to_owned(),
        "youtube" => "youtube".to_owned(),
        "url" | "remote" | "remote_url" => {
            let uri = source_uri.unwrap_or_default().to_ascii_lowercase();
            if uri.contains("bilibili.com") || uri.contains("b23.tv") {
                "bilibili".to_owned()
            } else if uri.contains("youtube.com") || uri.contains("youtu.be") {
                "youtube".to_owned()
            } else {
                "remote_url".to_owned()
            }
        }
        "" => "unknown".to_owned(),
        other => other
            .chars()
            .map(|character| {
                if character.is_ascii_alphanumeric() || character == '_' || character == '-' {
                    character
                } else {
                    '_'
                }
            })
            .collect(),
    }
}

fn external_id_from_uri(uri: Option<&str>) -> Option<String> {
    let uri = uri?.trim();
    if uri.is_empty() {
        return None;
    }

    // Preserve the provider's existing canonical URI as the source of truth.
    // Extract only well-known stable IDs; do not parse arbitrary query parameters.
    if let Some((_, tail)) = uri.split_once("/video/") {
        let id = tail
            .split(['?', '/', '&'])
            .next()
            .unwrap_or_default()
            .trim();
        if id.starts_with("BV") || id.starts_with("av") {
            return Some(id.to_owned());
        }
    }
    if let Some((_, tail)) = uri.split_once("youtu.be/") {
        let id = tail.split(['?', '/', '&']).next().unwrap_or_default().trim();
        if !id.is_empty() {
            return Some(id.to_owned());
        }
    }
    if let Some((_, tail)) = uri.split_once("v=") {
        let id = tail.split(['&', '#']).next().unwrap_or_default().trim();
        if !id.is_empty() {
            return Some(id.to_owned());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(source_type: &str, source_uri: Option<&str>) -> Video {
        Video {
            id: "video-1".into(),
            course_id: "course-1".into(),
            title: "  Calculus lecture  ".into(),
            source_type: source_type.into(),
            source_uri: source_uri.map(str::to_owned),
            file_path: "/media/lecture.mp4".into(),
            duration_ms: Some(60_000),
            width: Some(1920),
            height: Some(1080),
            order_index: 0,
            data_dir: "/data/video-1".into(),
            processed_status: "done".into(),
            subtitle_path: None,
            subtitle_lang: Some("zh-CN".into()),
            subtitle_autocorrect: None,
            subtitle_missing: None,
            bilibili_cid: None,
            crop_top: None,
            crop_right: None,
            crop_bottom: None,
            crop_left: None,
            created_at: 1,
            folder_id: None,
        }
    }

    fn segment(id: i64, index: i64, start_ms: i64, end_ms: i64, text: &str) -> TranscriptSegment {
        TranscriptSegment {
            id,
            video_id: "video-1".into(),
            segment_idx: index,
            start_ms,
            end_ms,
            text: text.into(),
        }
    }

    #[test]
    fn maps_legacy_source_types_to_stable_adapter_keys() {
        let bilibili = video("bilibili", Some("https://www.bilibili.com/video/BV1xx411c7mD"));
        assert_eq!(video_to_content_asset(&bilibili).unwrap().source.adapter, "bilibili");
        assert_eq!(
            video_to_content_asset(&bilibili).unwrap().source.external_id.as_deref(),
            Some("BV1xx411c7mD")
        );

        let local = video("local", None);
        assert_eq!(video_to_content_asset(&local).unwrap().source.adapter, "local_file");

        let youtube = video("url", Some("https://youtu.be/abc123"));
        let asset = video_to_content_asset(&youtube).unwrap();
        assert_eq!(asset.source.adapter, "youtube");
        assert_eq!(asset.source.external_id.as_deref(), Some("abc123"));
    }

    #[test]
    fn transcript_units_keep_timestamps_language_and_database_identity() {
        let video = video("bilibili", Some("https://www.bilibili.com/video/BV1xx411c7mD"));
        let units = transcript_segments_to_content_units(
            &video,
            &[segment(9, 1, 1_500, 2_500, "第二句"), segment(8, 0, 0, 1_000, "第一句")],
        )
        .unwrap();

        assert_eq!(units.len(), 2);
        assert_eq!(units[0].unit_id, "transcript:video-1:8");
        assert_eq!(units[0].ordinal, 0);
        assert_eq!(units[0].text, "第一句");
        assert_eq!(units[0].language.as_deref(), Some("zh-CN"));
        assert_eq!(units[0].location.time.unwrap().start_ms, 0);
        assert_eq!(units[1].location.time.unwrap().end_ms, 2_500);
    }

    #[test]
    fn rejects_foreign_segments_negative_indices_and_invalid_timestamps() {
        let video = video("local", None);

        let mut foreign = segment(1, 0, 0, 1_000, "text");
        foreign.video_id = "another-video".into();
        assert!(transcript_segments_to_content_units(&video, &[foreign]).is_err());

        assert!(transcript_segments_to_content_units(
            &video,
            &[segment(2, -1, 0, 1_000, "text")]
        )
        .is_err());

        assert!(transcript_segments_to_content_units(
            &video,
            &[segment(3, 0, 2_000, 1_000, "text")]
        )
        .is_err());

        assert!(transcript_segments_to_content_units(
            &video,
            &[segment(4, 0, 0, 1_000, "   ")]
        )
        .is_err());
    }

    #[test]
    fn slide_ocr_units_convert_zero_based_pages_and_keep_video_time() {
        let video = video("local", None);
        let slides = vec![
            SlideRow {
                id: 12,
                video_id: "video-1".into(),
                image_path: "slide-2.jpg".into(),
                composed_path: None,
                start_ms: 5_000,
                end_ms: Some(9_000),
                page_no: 1,
                ocr_text: Some("第二页内容".into()),
            },
            SlideRow {
                id: 11,
                video_id: "video-1".into(),
                image_path: "slide-1.jpg".into(),
                composed_path: None,
                start_ms: 0,
                end_ms: Some(5_000),
                page_no: 0,
                ocr_text: Some("第一页内容".into()),
            },
            SlideRow {
                id: 13,
                video_id: "video-1".into(),
                image_path: "slide-3.jpg".into(),
                composed_path: None,
                start_ms: 9_000,
                end_ms: None,
                page_no: 2,
                ocr_text: None,
            },
        ];

        let units = slide_rows_to_content_units(&video, &slides).unwrap();
        assert_eq!(units.len(), 2);
        assert_eq!(units[0].unit_id, "slide:video-1:11");
        assert_eq!(units[0].location.page_number, Some(1));
        assert_eq!(units[0].location.time.unwrap().start_ms, 0);
        assert_eq!(units[1].location.page_number, Some(2));
        assert_eq!(units[1].location.time.unwrap().end_ms, 9_000);
    }

    #[test]
    fn slide_ocr_adapter_rejects_foreign_rows_and_invalid_page_times() {
        let video = video("local", None);
        let mut foreign = SlideRow {
            id: 1,
            video_id: "other-video".into(),
            image_path: "slide.jpg".into(),
            composed_path: None,
            start_ms: 0,
            end_ms: Some(1_000),
            page_no: 0,
            ocr_text: Some("text".into()),
        };
        assert!(slide_rows_to_content_units(&video, std::slice::from_ref(&foreign)).is_err());
        foreign.video_id = "video-1".into();
        foreign.page_no = -1;
        assert!(slide_rows_to_content_units(&video, std::slice::from_ref(&foreign)).is_err());
        foreign.page_no = 0;
        foreign.start_ms = 2_000;
        foreign.end_ms = Some(1_000);
        assert!(slide_rows_to_content_units(&video, std::slice::from_ref(&foreign)).is_err());
    }

    #[test]
    fn unified_video_snapshot_combines_transcript_and_slide_evidence() {
        let video = video("bilibili", Some("https://www.bilibili.com/video/BV1xx411c7mD"));
        let transcripts = [segment(7, 0, 0, 1_000, "字幕内容")];
        let slides = [SlideRow {
            id: 3,
            video_id: "video-1".into(),
            image_path: "slide.jpg".into(),
            composed_path: None,
            start_ms: 0,
            end_ms: Some(2_000),
            page_no: 0,
            ocr_text: Some("课件内容".into()),
        }];

        let snapshot = video_content_snapshot(&video, &transcripts, &slides).unwrap();
        snapshot.validate().unwrap();
        assert_eq!(snapshot.asset.asset_id, "video-1");
        assert_eq!(snapshot.units.len(), 2);
        let transcript_evidence = snapshot.evidence_for_unit("transcript:video-1:7").unwrap();
        let slide_evidence = snapshot.evidence_for_unit("slide:video-1:3").unwrap();
        assert_eq!(snapshot.resolve_evidence(&transcript_evidence).unwrap().text, "字幕内容");
        assert_eq!(snapshot.resolve_evidence(&slide_evidence).unwrap().text, "课件内容");
        assert_eq!(slide_evidence.location.page_number, Some(1));
    }

    #[test]
    fn snapshot_is_read_only_and_preserves_existing_video_identity() {
        let video = video("local", None);
        let (asset, units) = video_with_transcript_snapshot(
            &video,
            &[segment(1, 0, 0, 1_000, "intro")],
        )
        .unwrap();

        assert_eq!(asset.asset_id, video.id);
        assert_eq!(asset.course_id, video.course_id);
        assert_eq!(units[0].asset_id, video.id);
        assert_eq!(asset.content_hash, None);
    }
}
