BEGIN TRANSACTION;

-- Add independent private-site access, defaulting existing installations to public.
DEFINE FIELD IF NOT EXISTS admin.access ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS admin.access.private ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET admin.access.private = false
WHERE admin.access.private = NONE;

-- Add explicit semantic alternate colors using the current light-mode tints as defaults.
DEFINE FIELD IF NOT EXISTS appearance.colors.linkAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#D0EAFE" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.infoAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#DBDAF1" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.successAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#BEF3E4" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.warningAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FFECBA" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.dangerAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FDD7CF" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
UPDATE appSettings SET
    appearance.colors.linkAlt = appearance.colors.linkAlt ?? "#D0EAFE",
    appearance.colors.infoAlt = appearance.colors.infoAlt ?? "#DBDAF1",
    appearance.colors.successAlt = appearance.colors.successAlt ?? "#BEF3E4",
    appearance.colors.warningAlt = appearance.colors.warningAlt ?? "#FFECBA",
    appearance.colors.dangerAlt = appearance.colors.dangerAlt ?? "#FDD7CF"
WHERE appearance.colors.linkAlt = NONE
    OR appearance.colors.infoAlt = NONE
    OR appearance.colors.successAlt = NONE
    OR appearance.colors.warningAlt = NONE
    OR appearance.colors.dangerAlt = NONE;

-- Record the 2026.8.1 migration version.
UPSERT migration SET version = '2026.8.1', time = time::now()
WHERE version = '2026.8.1';
COMMIT;
