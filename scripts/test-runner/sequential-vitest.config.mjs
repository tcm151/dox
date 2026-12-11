import { defineConfig } from "vitest/config"
import { BaseSequencer } from "vitest/node"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")

class SequentialTestSequencer extends BaseSequencer {
    async sort(files) {
        return [...files].sort((left, right) => left.moduleId.localeCompare(right.moduleId))
    }
}

export default defineConfig({
    resolve: {
        alias: {
            "@@": projectRoot,
        },
    },
    test: {
        sequence: {
            sequencer: SequentialTestSequencer,
        },
    },
})
