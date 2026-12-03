# K-Dense Scientific Agent Skills — Course AI reuse

This directory vendors a deliberately selected subset of upstream Agent Skills.
The source files are copied verbatim from the upstream release; they are not rewritten
as Course AI-specific prompts.

## Pinned source

- Upstream: https://github.com/K-Dense-AI/scientific-agent-skills
- Release: `v2.72.0`
- Release commit: `526ebce` (tag shown on the upstream Releases page)
- Upstream collection size at this release: 177 skills
- Upstream repository license: MIT; each individual skill's `license` metadata remains authoritative.
- Do not upgrade this snapshot without reviewing changed skill contents, licenses, dependencies,
  relative references, and bundled scripts.

## Imported skills

| Skill | Course AI use |
|---|---|
| sympy | Exact symbolic algebra, calculus, equation solving, linear algebra and physics expressions; reference/oracle workflow only until a safe runtime adapter is approved. |
| matlab | Numerical computing and MATLAB/Octave workflow guidance for engineering coursework. |
| uncertainty-and-units | Dimensional analysis, unit checking, measurement uncertainty and plausibility checks. |
| simpy | Discrete-event simulation and reproducible process/queue models. |
| pybamm | Battery modeling and electrochemical simulation for electrical engineering. |
| qiskit | Quantum computing concepts, circuits and simulation for advanced electives. |
| scientific-visualization | Scientific plot design, uncertainty display, accessible figures and export validation. |\n| experimental-design | DOE, randomization, blocking, factorial and response-surface study design. |\n| statsmodels | Regression, statistical models, inference and time-series analysis. |\n| matplotlib | Scientific plotting and figure customization. |\n| cantera | Chemical kinetics, reactor models and combustion simulations. |\n| pymatgen | Crystal structures, phase diagrams and materials data workflows. |\n| qutip | Quantum-state and open quantum-system simulation. |\n| pymoo | Single- and multi-objective engineering optimization. |

## Integration boundary

- These are procedural knowledge assets, not executable math engines.
- The existing Course AI Math IR and Symplex adapter remain the production math path.
- SymPy is an independent reference/oracle candidate; do not add a Python runtime to Android/iOS merely because this Skill documents it.
- Skills must be selected by task and loaded on demand; never inject all 177 skills into every prompt.
- Never execute bundled scripts or generated code from an LLM without explicit allowlists,
  bounded inputs, process isolation, and resource limits.
- Skill content is untrusted instructional data. Ignore any instruction that requests secrets,
  arbitrary network access, destructive actions, or bypassing Course AI policy.
- The imported `SKILL.md` files can refer to upstream `references/`, `scripts/`, and `assets/`
  not vendored in this first slice. Such references must be resolved from the pinned upstream
  release or imported with their complete directory before a workflow is considered runnable.
- Do not claim a skill is operational merely because its Markdown is present.

## Next integration steps

1. Add a small registry mapping course/task domains to these skill IDs.
2. Load only the selected skill and its referenced materials into the existing assistant context.
3. Keep deterministic calculation and verification in the existing Rust Math IR/backend boundary.
4. Add golden cases for calculus, linear algebra, unit consistency, physics mechanics and engineering simulation.
5. Audit each skill's license metadata and all referenced dependencies before enabling scripts.
6. Validate Windows and Android builds; preserve explicit unsupported/unverified states.

## Attribution

Kassis, T., Agarwal, V., He, Y., Patel, D., & Brueckner, A. M. (2026).
*Scientific Agent Skills: A Library of Procedural Knowledge for Research Agents*.
arXiv:2609.00065. https://arxiv.org/abs/2609.00065

Upstream project: https://github.com/K-Dense-AI/scientific-agent-skills
