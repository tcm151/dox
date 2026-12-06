import { defineConfig } from "vitest/config"
import { BaseSequencer } from "vitest/node"

class SequentialTestSequencer extends BaseSequencer {
    async sort(files) {
        return [...files].sort((left, right) => left.moduleId.localeCompare(right.moduleId))
    }
}

export default defineConfig({
    test: {
        sequence: {
            sequencer: SequentialTestSequencer,
        },
    },
})
