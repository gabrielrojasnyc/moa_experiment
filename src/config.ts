import { readFile } from 'fs/promises';
import YAML from 'yaml';
import { z } from 'zod';

// Schema for model configuration
const ModelComboSchema = z.object({
  proposers: z.array(z.string()),
  aggregator_synthesis: z.string(),
  aggregator_vote: z.string()
});

const ModelsConfigSchema = z.record(z.string(), ModelComboSchema);

export type ModelCombo = z.infer<typeof ModelComboSchema>;
export type ModelsConfig = z.infer<typeof ModelsConfigSchema>;

export async function loadModelsConfig(filePath: string): Promise<ModelsConfig> {
  try {
    const fileContent = await readFile(filePath, 'utf-8');
    const yamlData = YAML.parse(fileContent);
    return ModelsConfigSchema.parse(yamlData);
  } catch (error) {
    throw new Error(`Failed to load models config from ${filePath}: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Get all unique models from the config
export function getAllModels(config: ModelsConfig): string[] {
  const models = new Set<string>();
  
  for (const combo of Object.values(config)) {
    // Add all proposers
    combo.proposers.forEach(model => models.add(model));
    // Add aggregators
    models.add(combo.aggregator_synthesis);
    models.add(combo.aggregator_vote);
  }
  
  return Array.from(models).sort();
}
