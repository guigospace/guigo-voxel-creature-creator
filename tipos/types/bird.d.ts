/** @type {import('guigo-voxel-rig').RigDefinition} */
export const BIRD: import("guigo-voxel-rig").RigDefinition;
/**
 * Aves prontas: `createCreature('bird', BIRD_PRESETS.eagle.cfg)`. Cada uma traz o nome em português (`label`).
 * @type {Record<'hen' | 'crow' | 'eagle' | 'owl' | 'duck' | 'mount', { label: string, cfg: Record<string, string | number | boolean> }>}
 */
export const BIRD_PRESETS: Record<"hen" | "crow" | "eagle" | "owl" | "duck" | "mount", {
    label: string;
    cfg: Record<string, string | number | boolean>;
}>;
