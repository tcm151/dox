---
name: validation
description: "Use when validating requests or other inputs with ClassicForum Validator, or when adding client form checks with useValidation()."
argument-hint: "Optional focus: fields, arrays, nested objects, or custom rules"
---

# Request Validation

Use `server/utils/repos/RequestValidator.ts` for runtime request validation before side effects. It extends the browser-safe `Validator` in `shared/utils/Validator.ts`, which also exports the shared `rules`. Client forms use `useValidation()` from `app/utils/validation.ts`.

## Validate an Object

Use `.fields()` for multiple fields. Write the map as a multiline inline object literal and reference shared rules so the expected shape is visible at the call site.

```ts
new RequestValidator("ProfileInput")
    .fields(body, {
        name: rules.user.name,
        link: optionalRule(rules.string),
        description: optionalRule(rules.user.description),
    })
    .confirm()
```

`readBody<T>()` does not validate at runtime. `.fields()` guards the object before reading its own properties. It reports unknown keys and still checks the declared fields. Use `{ allowUnknown: true }` only for an intentionally partial map.

Leave the root request unscoped: report `title` or `items[0].quantity`, not `body.title` or `body.items[0].quantity`. Use a scope for a real nested section.

Use `allowKeys` for specific keys outside the field map that are checked separately or intentionally ignored, such as the settings body `id` when the URL selects the record. A key with a rule in the map is still validated.

Use `objectRule(fieldRules, options?)` for a nested object inside a field map, an array, or an optional field. It rejects unknown keys by default; use `allowKeys` for specific exceptions or `objectFieldsRule(fieldRules)` when any extra keys should be allowed. Use `.object()` with a callback when the shape or checks depend on other values.

See [SettingsManager](../../../server/utils/repos/SettingsManager.ts) for a full settings object composed from nested field maps, `arrayRule()`, and `allOf()`.

## Direct Fields

- Use `new RequestValidator(name, body)` before reading top-level fields for direct checks. It rejects missing and non-object bodies immediately. Omit the second argument for standalone checks.
- Chain `.string()`, `.boolean()`, `.number()`, and `.integer()` with field names. Integer bounds use `{ min, max }`.
- Pass `rules.string` or `rules.boolean` directly for type-only checks in arrays, optional fields, and field maps.
- Use `textRule({ minLength: 1 })` for nonblank text. Use `.notEmpty()` after a type check only when whitespace should count as content.
- Use `.optional(value, rule, field)` for a single optional rule or `.optional(value, callback, field?)` for multiple checks. The callback inherits the field path. Both forms skip only `undefined`; validate `null` when the field is present.
- Prefer `.match()` when a shared rule applies to a single field.
- For a strict single-field request, guard the body and use `.keys(body, [field])` before the direct field check.
- Prefer an inline fluent chain for unconditional top-level checks. Use a named validator when checks are conditional or need reuse.
- Name Validator callback parameters `v`. Name the tested value for its field when possible, such as `t` for title or `m` for mode; avoid generic names like `x`.
- Inside `.each()` and `.object()` callbacks, put each validation on its own statement instead of chaining checks. Callbacks inherit the scoped field path, so omit the field argument when checking the item itself.
- Call `.confirm()` once after all checks and before database writes or other side effects.

```ts
new RequestValidator("TopicPin", body)
    .keys(body, ["active"])
    .boolean(body.active, "active")
    .confirm()
```

## Arrays

Use `.array()` to check the array itself and `.each()` to check its items. Put `minLength` and `maxLength` on `.array()`. Pass a shared rule or an item callback to `.each()`.

```ts
new RequestValidator("TopicSelection", body)
    .array(body.topics, "topics", { minLength: 1 })
    .each(body.topics, "topics", recordIdRule("topic"))
    .confirm()
```

Always pair `.each()` with `.array()` for unvalidated input. `.each()` skips non-arrays without adding a duplicate type error, but checks items even when the array fails its length check. Use `arrayRule(itemRule, limits?)` when a field map or optional check needs one rule for the whole array.

## Custom Rules

- Use `.test(value, predicate, message, field?)` only for one-off rules. Prefer reusable methods such as `.in()` and `.url()` when they fit.
- Use `.require(condition, message, field?)` for a boolean condition, such as comparing two fields. A failed requirement adds an issue at the current scope without throwing.
- Use `.match(value, rule, field?)` with a typed rule from `rules`. Use `.regex(value, /pattern/, field?)` for a custom regular expression.
- Use `choiceRule(values)`, `patternRule(pattern)`, or `textRule(limits)` when a field map needs a local rule and no shared rule describes that field.
- Use `.recordId(value, field, tables)` for a direct record ID check or `recordIdRule(tables)` when composing one into an array, optional field, or field map. Pass a table name or a nonempty list of allowed tables.
- Use `integerRule({ min, max })` when a field map or array needs integer bounds and no existing named rule describes the field.
- Use `.in(value, allowedValues)` inside a scoped callback; use `.in(value, field, allowedValues)` for a top-level field.
- Checks accumulate; they do not stop after the first error. Make predicates safe for invalid input types.
- Use `allOf(rule, ...)` when several existing rules check the same value. It keeps all issues in rule order. Use a callback for conditional checks or rules on different values.
- `.test()` and `.match()` accept an optional field name; nested callbacks inherit their scoped path.
- Use `.object(value, "field", callback)` for nested objects. Use `.object(value, callback)` to check an object before reading its fields without adding a path segment. Neither form runs the callback for arrays or non-objects.

## Client Forms

Use `useValidation().check(rule, value)` for passive form checks. For submissions, assign a fresh `useValidation()` chain to `const validation` and put each `.match(value, rule, label)` on its own indented line, even for one field. Leave a blank line before the separate `if (!validation.report()) return` guard. Do not put the chain inside the guard.

```ts
const validation = useValidation()
    .match(replyText.value, rules.thread.content, "Reply")

if (!validation.report()) return
```

Bind `rule.html` for native limits. Text rules expose only `maxlength`; minima ignore surrounding whitespace and maxima count the submitted value. Number controls may override the UI step or display different units without changing the server rule.

## Extending Validator

- Keep one-off domain rules in `.test()`. When a missing rule is useful across routes, add a reusable method or option to `shared/utils/Validator.ts` instead of repeating predicates.
- Follow existing field-path and error-message behavior. Reusable checks must handle unknown input safely.
- Implement either `error(value)` for one message or `issues(value)` for ordered messages with relative paths, not both. Form warnings use the first issue per field; request validation keeps every issue.
- Add focused tests for new reusable rules, including invalid types and boundary cases where relevant.

## Errors

- Call `.confirm()` once after completing request validation. `RequestValidator` throws a 400 error with all accumulated messages.
- Use `.isValid()` and `.errorMessage` when a caller must handle invalid data without throwing, such as translating an upstream provider response into a 502.
- Keep authentication, authorization, and database-state checks in their existing route or transaction paths; `Validator` checks input shape and values.
