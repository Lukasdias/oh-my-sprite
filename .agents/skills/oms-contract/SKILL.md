---
name: oms-contract
description: Trace and verify oh-my-sprite API, MCP, desktop and persistence changes when implementing a feature or diagnosing interface drift.
---

Start at the project root. Compare docs/architecture.md with the actual schema, route registration and client call. Identify missing components explicitly. Treat the table as proposed until registration is observable.

Trace one request with synthetic data through each affected boundary. Check the returned ID belongs to the same project, compare actual serialized fields with the client types and test a rejected input. For job changes, exercise a cancellation racing completion and inspect persisted state after restart.

For MCP changes, enumerate tools through a real client and inspect image content and stdout framing. If only an adapter test runs, label it adapter-only. For provider changes, verify that missing keys cannot trigger a paid fallback. Keep network tests isolated from default checks.

Update affected contracts and tests together. Report the observed request, result, evidence location and any untested boundary.
