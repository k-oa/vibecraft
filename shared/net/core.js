// core: the engine's own protocol. Declarations only (the engine code is in server/ and client/).
//   - world sync: column_edits (full edits of a column coming into range), blocks (live changes)
//   - entity replication: entities (spawn / update / remove, component records, see server/net/Replication.js)
//   - cell-state layers: cell_states (changes + column snapshots)
//   - console: command / command_result, say (a line of text for the HUD)
// Components every entity may have: prefab (which entities.json prefab it is), pos, vel.
// Server-only components (not declared here, never sent): owner {session, predicts: [component names the owner's
// client predicts itself]}, transient (do not save with the column).
export default {
  name: 'core',
  sides: [],
  messages: {
    sync_radius: { dir: 'c2s', fields: { r: 'u16' } },
    command: { dir: 'c2s', fields: { line: 'str' } },
    command_result: { dir: 's2c', fields: { ok: 'bool', text: 'str' } },
    say: { dir: 's2c', fields: { text: 'str' } },
    column_edits: { dir: 's2c', fields: { cols: { $list: { cx: 'i32', cz: 'i32', idx: 'u32[]', cells: 'u32[]' } } } },
    blocks: { dir: 's2c', fields: { xyz: 'i32[]', cells: 'u32[]' } },
    cell_states: { dir: 's2c', fields: { layers: { $list: { layer: 'u8', reset: 'i32[]', xyz: 'i32[]', values: 'u32[]' } } } },
    entities: { dir: 's2c', fields: { spawn: { $list: { id: 'u32', comps: 'u8[]' } }, update: { $list: { id: 'u32', comps: 'u8[]', gone: 'u8[]' } }, remove: 'u32[]' } },
  },
  components: {
    prefab: { sync: 'all', fields: { name: 'str' } },
    pos: { sync: 'all', persist: true, fields: { x: 'f64', y: 'f64', z: 'f64' } },
    vel: { sync: 'all', persist: true, fields: { x: 'f32', y: 'f32', z: 'f32' } },
  },
};
