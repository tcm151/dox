---
name: validation
description: "Use when validating request bodies or other inputs with the ClassicForum Validator class."
argument-hint: "Optional focus: fields, arrays, nested objects, or custom rules"
---

# Request Validation

Use `server/utils/repos/RequestValidator.ts` for runtime request validation before side effects. It extends the browser-safe `Validator` in `shared/utils/Validator.ts`, which also exports `rules` and `useValidation()`.

## Validate an Object

```ts
new RequestValidator("ProfileUpdate")
    .fields(body, {
        name: rules.user.name,
        link: optionalRule(rules.string),
        description: optionalRule(rules.user.description),
    })
    .confirm()
```

`readBody<T>()` supplies a TypeScript type, not runtime validation. `.fields()` checks that the body is an object before reading its own properties, so it does not need a separate constructor guard. Treat fields as required unless wrapped in `optionalRule()`. Omission means `undefined`, not `null`. Extra keys are ignored unless you pass `{ strict: true }` as the fourth argument.

Use `objectRule(fieldRules, options?)` for a nested object inside a field map, an array, or an optional field. It follows the same rules as `.fields()`; opt into strict checking at each level where unknown keys should fail. Use `.object()` with a callback when the shape or checks depend on other values.

## Direct Fields

- Use `new RequestValidator(name, body)` before reading top-level fields for direct checks. It rejects missing and non-object bodies immediately. Omit the second argument for standalone checks.
- Chain `.string()`, `.boolean()`, `.number()`, and `.integer()` with field names. Integer bounds use `{ min, max }`.
- Pass `rules.string` directly when an array, optional field, or field map needs a string type check without length or format constraints.
- Chain `.notEmpty(value, field)` after string or array validation when empty values are not allowed.
- Use `.optional(value, rule, field)` for a single optional rule or `.optional(value, callback, field?)` for multiple checks. The callback inherits the field path. Both forms skip only `undefined`; validate `null` when the field is present.
- Prefer `.match()` when a shared rule applies to a single field.
- Prefer an inline fluent chain for unconditional top-level checks. Use a named validator when checks are conditional or need reuse.
- Name Validator callback parameters `v`. Name the tested value for its field when possible, such as `t` for title or `m` for mode; avoid generic names like `x`.
- Inside `.array()` and `.object()` callbacks, put each validation on its own statement instead of chaining checks. Callbacks inherit the scoped field path, so omit the field argument when checking the item itself.
- Call `.confirm()` once after all checks and before database writes or other side effects.

```ts
new RequestValidator("TopicPin", body)
    .boolean(body.active, "active")
    .integer(body.priority, "priority", { min: 0, max: 10 })
    .confirm()
```

## Custom Rules

- Use `.test(value, predicate, message, field?)` only for one-off rules. Prefer reusable methods such as `.in()` and `.url()` when they fit.
- Use `.require(condition, message, field?)` for a boolean condition, such as comparing two fields. A failed requirement adds an issue at the current scope without throwing.
- Use `.match(value, rule, field?)` with a typed rule from `rules`. Use `.regex(value, /pattern/, field?)` for a custom regular expression.
- Use `recordIdRule(table)` when composing a table-specific record ID check into an array, optional field, or field map.
- Use `.in(value, allowedValues)` inside a scoped callback; use `.in(value, field, allowedValues)` for a top-level field.
- Checks accumulate; they do not stop after the first error. Make predicates safe for invalid input types.
- Use `allOf(rule, ...)` when several existing rules check the same value. It keeps all issues in rule order. Use a callback for conditional checks or rules on different values.
- `.test()` and `.match()` accept an optional field name; nested callbacks inherit their scoped path.
- Pass a rule to `.array(value, "field", rule)` when the same rule applies to every item. Use an item callback for checks that need the index or depend on the item's fields. Optional arrays should only be checked when provided.
- Use `.object(value, "field", callback)` for nested objects. Use `.object(value, callback)` to check an object before reading its fields without adding a path segment. Neither form runs the callback for arrays or non-objects.

## Extending Validator

- Keep one-off domain rules in `.test()`. When a missing rule is useful across routes, add a reusable method or option to `shared/utils/Validator.ts` instead of repeating predicates.
- Reuse typed rules directly in forms with `useValidation().check(rule, value)` and bind `rule.html` when it exposes native constraints. Text rule minima count trimmed input unless the rule specifies `minLengthMode: "raw"` to preserve an existing contract. Maxima count raw input.
- Follow existing field-path and error-message behavior. Reusable checks must handle unknown input safely.
- Implement either `error(value)` for one message or `issues(value)` for ordered messages with relative paths, not both. Form warnings use the first issue per field; request validation keeps every issue.
- Add focused tests for new reusable rules, including invalid types and boundary cases where relevant.

## Errors

- Call `.confirm()` once after completing request validation. `RequestValidator` throws a 400 error with all accumulated messages.
- Use `.isValid()` and `.errorMessage` when a caller must handle invalid data without throwing, such as translating an upstream provider response into a 502.
- Keep authentication, authorization, and database-state checks in their existing route or transaction paths; `Validator` checks input shape and values.
