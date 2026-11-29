import type { AppSettings } from "@@/shared/types"

export const useSettings = defineStore("app.settings", () => {
    const app = ref<AppSettings>({
        id: "appSettings:default", 
        admin: {
            registration: {
                mode: "public",
                inviteExpiry: "",
            },
        },
        about: {
            summary: "",
        },
        email: {
            support: "",
            additional: "",
            spool: {
                dailyLimit: 100,
                batchLimit: 10,
                maxRetries: 3,
            },
        },
        moderation: {
            perTopic: 3,
            threshold: 2,
            slowModes: [30, 60, 300, 900],
        },
        content: {
            visibility: {
                nsfw: "mask",
                spoiler: "mask",
            },
        },
        voting: {
            enabled: true,
            misleading: true,
            negative: true,
        },
        topics: {
            perSubmission: 3,
            restrict: false,
            allowed: [],
        },
        feeds: {
            search: true,
            discover: true,
            topics: true,
            posts: true,
            links: false,
            threads: true,
            images: true,
            audio: false,
            video: false,
            polls: false,
            hot: {
                recency: 24,
            },
        },
        posts: {
            enabled: true,
        },
        links: {
            enabled: false,
        },
        threads: {
            enabled: true,
        },
        media: {
            tokens: {
                enabled: false,
            },
            images: {
                enabled: true,
                uploadLimit: 10,
                attachments: {
                    posts: true,
                    threads: true,
                },
            },
            gallery: {
                enabled: true,
            },
            audio: {
                enabled: false,
                uploadLimit: 100,
            },
            video: {
                enabled: false,
                uploadLimit: 500,
            }
        },
        polls: {
            enabled: false,
        },
        misc: {
            feedback: {
                enabled: true,
                allowAnonymous: false,
            }
        }
    })

    async function refresh() {
        app.value = await useApi<AppSettings>("/api/settings/default", {
            method: "GET"
        })
    }

    return { app, refresh }
})