# Third-party notices

## BiliLearn-AI

- Repository: https://github.com/yxyusage/BiliLearn-AI
- Upstream revision used for this adaptation: `666c3e00b3c5e54ad44dad0e4e964371a66c5cda`
- Adapted source: `backend/app/services/prompts.py` (`NOTE_STYLES` and note-generation quality rules)
- Local adaptation: `course-ai/src-tauri/src/llm/bililearn_reuse.rs`
- Scope: academic subject-organization and note-quality prompt guidance only. The Python application, database, API layer, and UI are not vendored.

The adapted material is distributed under the upstream MIT License:

MIT License

Copyright (c) 2025 BiliLearn-AI contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Symplex 0.60.1

- Project: Symplex, exact symbolic mathematics for Rust
- Source: https://github.com/cgorski/symplex
- Crate: https://crates.io/crates/symplex/0.60.1
- License: MIT OR Apache-2.0
- Usage: Course AI general-purpose symbolic mathematics backend
- Version policy: exact version pin; review upstream changes and run the full golden corpus before upgrading
- Local changes: Course AI uses an adapter and does not modify the upstream crate

The corresponding upstream license texts are included in:
- course-ai/src-tauri/licenses/symplex/LICENSE-MIT
- course-ai/src-tauri/licenses/symplex/LICENSE-APACHE

The Symplex package metadata specifies Rust 1.93.0 or newer. Its API is pre-1.0 and is kept behind the Course AI Math IR/backend boundary.
