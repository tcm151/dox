import type { Publication } from "@@/shared/types"

export function useAdminPublication() {
    const { data: publication, status, error, refresh } = useAuthenticatedDatasource<Publication>("/api/admin/publication")
    const loading = computed(() => status.value === "idle" || status.value === "pending")
    const publicationStatus = computed(() => {
        if (loading.value) return { message: "Loading publication...", color: "info", role: "status" }
        if (error.value) return { message: "Unable to load the publication.", color: "danger", role: "alert" }
    })

    return { publication, loading, publicationStatus, refresh }
}
