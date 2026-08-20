import path from "path"

process.env.FORGE_DB = ":memory:"
process.env.FORGE_MODELS_PATH = path.join(import.meta.dir, "plugin", "fixtures", "models-dev.json")
process.env.FORGE_DISABLE_MODELS_FETCH = "true"
