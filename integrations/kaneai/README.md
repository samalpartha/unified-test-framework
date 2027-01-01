# Optional KaneAI Integration Template

This folder provides a **vendor-optional, credential-free template** for teams that want to connect [LambdaTest AI Cloud (KaneAI)](https://github.com/apps/lambdatest-ai-cloud) for advisory PR test generation and root-cause analysis.

## Setup (Downstream Repositories Only)

1. Install the GitHub App on your fork or downstream repository.
2. Copy `config.yaml.example` to `.lambdatest/config.yaml` and `agent.md` to `.lambdatest/agent.md`.
3. Provide `LT_USERNAME`, `LT_ACCESS_KEY`, `LT_PROJECT_ID`, `LT_FOLDER_ID`, `LT_ASSIGNEE_ID`, and `LT_ENVIRONMENT_ID` via repository secrets or environment variables — never commit them.
4. Pair KaneAI PR comments with our deterministic change-impact planner (`npm run quality:plan -- <changed-files>`) and keep full deterministic suites as the merge gate.
