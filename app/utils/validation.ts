import { getRuleIssues, type ValidationRule } from "../../shared/utils/Validator"

export function useValidation() {
    const warnings: string[] = []

    return {
        check(rule: ValidationRule, value: unknown): boolean {
            return getRuleIssues(rule, value).length === 0
        },
        match(value: unknown, rule: ValidationRule, label: string) {
            const [issue] = getRuleIssues(rule, value)
            if (issue) warnings.push(`${label} ${issue.message}.`)
            return this
        },
        report(): boolean {
            if (warnings.length === 0) return true
            const hints = useHints()
            for (const warning of warnings) hints.addWarning(warning)
            return false
        },
    }
}
