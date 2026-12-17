# Ticket 0199: `Explore TypeScript Namespaces for Application DX`

## Status
- State: `In Progress`
- Priority: `Medium`
- Next: `Check Nuxt's generated declarations and typecheck the representative import in a runnable checkout.`

## Goal
Evaluate whether TypeScript namespaces could make related application types and APIs easier to discover and use. Recommend a low-risk approach that fits the app's existing Nuxt and ES module conventions.

## Requirements
- [x] Document current type and module organization and identify concrete developer-experience problems namespaces might address.
- [ ] Assess namespace patterns against ES modules, Nuxt auto-imports and aliases, typechecking, generated types, and runtime or bundle behavior.
- [x] Record an adopt, avoid, or limited-use recommendation with a representative example and an incremental implementation plan; do not change production code as part of this investigation.

## Tasks
- [x] Inventory relevant type declarations, imports, and aliases in the app, server, and shared code.
- [ ] Compare namespace-based organization with the existing module-based patterns, using a focused typecheck experiment if needed.
- [x] Document findings, tradeoffs, recommendation, and a suitable implementation pilot in this ticket.

## Notes
- Keep this ticket exploratory; any production adoption should be scoped separately after reviewing the recommendation.

## Source Assessment

- **Current layout:** `shared/types/index.ts` holds core domain contracts. `requests.ts`, `previews.ts`, and `payments.ts` group contracts by use. The thread detail page imports `Thread` through `@@/shared/types`. `ThreadManager` imports the same `Thread` and gets `CreateThreadRequest` from `@@/shared/types/requests`. No TypeScript namespace declarations were found in `app`, `server`, or `shared`.
- **What grouping would help:** Generic names can be ambiguous. For example, `payments.ts` imports the domain `Record` as `SurrealRecord` so it can also use TypeScript's built-in `Record<K, V>`. A local import alias already fixes that without renaming the shared type. For request and preview types, the existing module path tells readers which contract they are using.
- **Nuxt and typechecking:** `nuxt.config.ts` adds `@@/shared/types` to `imports.dirs`, and the root `tsconfig.json` references Nuxt's generated app, server, shared, and Node configs. An explicit type import uses the existing module alias and does not rely on a generated auto-import for the imported symbol. Moving top-level exports under a namespace would change how callers refer to them; do not assume Nuxt would keep generating the old names.
- **Runtime:** `import type` is erased, including the module import form `import type * as Requests`. A TypeScript namespace containing runtime values emits JavaScript for the namespace object, so it is not just a naming change. Generated declarations, typechecking, and bundle output have not been verified here.

### Recommendation

Keep the existing ES modules. Use named type imports by default and a local alias when a name conflicts. If a caller needs several types from the same module and the qualifier reads better, try a type-only module import before changing any exports:

```ts
import type * as Requests from "@@/shared/types/requests"

type ThreadContent = Requests.CreateThreadRequest["content"]
```

In a runnable checkout, check the generated declarations and try that import in a disposable copy of one existing thread caller. Run `yarn typecheck` there and check that other callers still use the existing named imports. Do not migrate production code for this ticket. Only propose a separate change if the example improves a real caller.

## Relevant Files
- `tsconfig.json`
- `nuxt.config.ts`
- `package.json`
- `app/`
- `server/`
- `shared/types/`
- `docs/Architecture.md`

## Progress Log
- 2026-12-17: Compared the current module layout with TypeScript namespaces. Recommended keeping ES modules and using local type aliases or type-only module imports when they help. No production code changed. Generated declarations and typecheck are still pending.
- 2026-12-08: Ticket created.
