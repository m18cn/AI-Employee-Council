// Frontend re-export of the plugin's built-in discussion-direction templates.
// The canonical data lives in ../../../lib/prompt-templates.js so Host prompts
// and the workbench always share the same 24 PRESET_TEMPLATES.
export {
  PRESET_TEMPLATES,
  normalizePromptTemplateIds,
  promptTemplatesFor,
} from '../../../lib/prompt-templates.js'
