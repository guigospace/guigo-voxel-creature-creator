export namespace OCTOPUS_PRESETS {
    namespace common {
        let name: string;
    }
    namespace ringed {
        let name_1: string;
        export { name_1 as name };
        export let size: number;
        export let tentacles: number;
        export let segments: number;
        export let thickness: number;
        export let pattern: string;
        export let skin: string;
        export let suckers: string;
        export let markings: string;
    }
    namespace squid {
        let name_2: string;
        export { name_2 as name };
        let size_1: number;
        export { size_1 as size };
        let tentacles_1: number;
        export { tentacles_1 as tentacles };
        let segments_1: number;
        export { segments_1 as segments };
        let thickness_1: number;
        export { thickness_1 as thickness };
        export let mantle: string;
        export let fins: boolean;
        let pattern_1: string;
        export { pattern_1 as pattern };
        let skin_1: string;
        export { skin_1 as skin };
        let suckers_1: string;
        export { suckers_1 as suckers };
        let markings_1: string;
        export { markings_1 as markings };
    }
    namespace kraken {
        let name_3: string;
        export { name_3 as name };
        let size_2: number;
        export { size_2 as size };
        let tentacles_2: number;
        export { tentacles_2 as tentacles };
        let segments_2: number;
        export { segments_2 as segments };
        let thickness_2: number;
        export { thickness_2 as thickness };
        let mantle_1: string;
        export { mantle_1 as mantle };
        export let eyes: string;
        let pattern_2: string;
        export { pattern_2 as pattern };
        let skin_2: string;
        export { skin_2 as skin };
        let suckers_2: string;
        export { suckers_2 as suckers };
        let markings_2: string;
        export { markings_2 as markings };
        export let iris: string;
    }
    namespace cyclops {
        let name_4: string;
        export { name_4 as name };
        let size_3: number;
        export { size_3 as size };
        let tentacles_3: number;
        export { tentacles_3 as tentacles };
        let segments_3: number;
        export { segments_3 as segments };
        let thickness_3: number;
        export { thickness_3 as thickness };
        let eyes_1: string;
        export { eyes_1 as eyes };
        let skin_3: string;
        export { skin_3 as skin };
        let suckers_3: string;
        export { suckers_3 as suckers };
        let markings_3: string;
        export { markings_3 as markings };
        let iris_1: string;
        export { iris_1 as iris };
    }
    namespace baby {
        let name_5: string;
        export { name_5 as name };
        let size_4: number;
        export { size_4 as size };
        let tentacles_4: number;
        export { tentacles_4 as tentacles };
        let segments_4: number;
        export { segments_4 as segments };
        let thickness_4: number;
        export { thickness_4 as thickness };
        let skin_4: string;
        export { skin_4 as skin };
        let suckers_4: string;
        export { suckers_4 as suckers };
        let markings_4: string;
        export { markings_4 as markings };
    }
}
/** @type {import('guigo-voxel-rig').RigDefinition} */
export const OCTOPUS: import("guigo-voxel-rig").RigDefinition;
