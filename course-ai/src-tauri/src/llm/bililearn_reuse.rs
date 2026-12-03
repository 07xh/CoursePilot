//! BiliLearn-AI 教材式笔记 Prompt 复用层。
//!
//! Source: https://github.com/yxyusage/BiliLearn-AI
//! Upstream revision: 666c3e00b3c5e54ad44dad0e4e964371a66c5cda
//! Adapted from backend/app/services/prompts.py (NOTE_STYLES and note quality rules).
//! Copyright (c) 2025 BiliLearn-AI contributors. See THIRD_PARTY_NOTICES.md.
//!
//! 只复用学科组织规范，不引入 Python/FastAPI/SQLAlchemy 运行时，也不改变
//! CoursePilot 的 Markdown 产物协议、Provider、RAG、数据库或 UI。

/// BiliLearn-AI 五类学科组织方式的 Rust 移植。
/// 模型应按讲稿内容选择适用方式，不得为了满足模板而编造未讲授内容。
pub const SUBJECT_STYLE_GUIDANCE: &str = r#"根据课程实际学科选择组织方式，不要强行套用不适用的结构：
- 通用课程：按「概念定义 → 原理讲解 → 示例 → 结论小结」的教材顺序组织小节。
- 英语：按「语言点/语法概念 → 例句讲解 → 用法归纳 → 易错提醒」组织，不要照抄听力原文。
- 数理类（高数/线代/概率论/物理）：严格按「核心定义 → 定理/公式推导（分步）→ 经典例题（题干+完整解答）→ 结论与适用条件 → 易错易混点」组织。
- 计算机类（组成原理/数据结构/算法/编程）：按「核心概念 → 原理/代码逻辑（给代码与分步讲解）→ 运行示例 → 易错坑点」组织。
- 文科类：按「核心概念 → 理论框架 → 对比辨析（表格）→ 案例分析 → 结论考点」组织。"#;

/// BiliLearn-AI 教材式笔记质量规则，适配 CoursePilot 现有 Markdown 输出协议。
pub const NOTE_QUALITY_GUIDANCE: &str = r#"教学质量要求：
1. 必须形成有逻辑的系统讲解，不能把讲稿改写成零碎短句的堆积。
2. 定义与术语要严谨；公式、定理的推导要给出完整且连续的关键步骤。
3. 例题应包含题干、方法选择依据、逐步解答和最终结论；只有讲稿确实讲过解法时才整理。
4. 每个结论必须保留适用条件；容易混淆的概念要明确对比。
5. 保留原讲稿中的公式、术语、关键结论和代码，不得臆造或擅自补全缺失推导。
6. 如果讲稿没有覆盖某个教学环节，就省略该环节，不得为了结构完整而编造内容。
7. 继续遵守 CoursePilot 的时间戳规则：引用必须对应输入讲稿中的真实时间，不得生成虚构出处。"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn subject_styles_cover_the_upstream_categories() {
        for category in ["通用课程", "英语", "数理类", "计算机类", "文科类"] {
            assert!(SUBJECT_STYLE_GUIDANCE.contains(category));
        }
    }

    #[test]
    fn math_notes_require_derivations_examples_and_conditions() {
        assert!(SUBJECT_STYLE_GUIDANCE.contains("定理/公式推导（分步）"));
        assert!(SUBJECT_STYLE_GUIDANCE.contains("完整解答"));
        assert!(SUBJECT_STYLE_GUIDANCE.contains("结论与适用条件"));
    }

    #[test]
    fn note_quality_rules_forbid_fabricated_coverage() {
        assert!(NOTE_QUALITY_GUIDANCE.contains("不得为了结构完整而编造内容"));
        assert!(NOTE_QUALITY_GUIDANCE.contains("真实时间"));
    }
}
