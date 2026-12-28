// The look of the bag window: flat dark plates over the living world, yellow for what is chosen or where something can go.
export const CSS = `
#bag{position:fixed;inset:0;z-index:4;display:none;touch-action:none;user-select:none;-webkit-user-select:none;color:#fff;font:600 14px/1.25 Nunito,system-ui,sans-serif;--cell:#241c26;--pan:#352b3a;--line:#5a4d60;--dim:#c3b8c6;--sel:#454a7d;--yes:#f9c22b}
#bag .st{position:absolute;transform-origin:0 0;height:408px}
#bag .a{position:absolute;box-sizing:border-box}
#bag .pan{background:var(--pan);border-radius:4px}
#bag .pl{background:#2e222fe6;border-radius:4px}
#bag button{font:700 15px/1 Nunito,system-ui,sans-serif;color:#fff;background:#4a3f51;border:0;border-radius:4px;padding:0 10px;cursor:pointer;touch-action:none;box-sizing:border-box}
#bag button:active{background:#fff;color:#241c26}#bag button:disabled{opacity:.45}
#bag button.on{background:var(--sel);box-shadow:inset 0 0 0 2px var(--yes)}#bag button.go{background:#1f7a55}
#bag button.top{background:#2e222fe6;padding:0}#bag button.top.on{background:var(--sel)}
#bag .c{position:absolute;background:var(--cell);border-radius:3px;box-sizing:border-box}
#bag .c.eq{background:#2e222fcc;box-shadow:inset 0 0 0 1px var(--line);display:grid;place-items:center}#bag .c.eq img{width:36px;height:36px;opacity:.3;filter:grayscale(1) brightness(1.6)}
#bag .c.eq.can{box-shadow:inset 0 0 0 3px var(--yes)}#bag .drag .eq:not(.can){opacity:.45}
#bag img{image-rendering:pixelated;display:block;pointer-events:none}
#bag .i{position:absolute;display:grid;place-items:center;border-radius:3px;box-sizing:border-box}#bag .i img{width:40px;height:40px}
#bag .i.sel{box-shadow:inset 0 0 0 2px var(--yes);background:var(--sel)}#bag .i.src{opacity:.25}
#bag .i em{position:absolute;right:3px;bottom:0;font:800 14px/1.1 Nunito,sans-serif;text-shadow:0 0 2px #241c26,0 0 2px #241c26,0 0 3px #241c26}
#bag .i u{position:absolute;left:2px;top:2px;width:8px;height:8px;background:var(--yes);box-shadow:0 0 0 2px #241c26}
#bag .hi{border-radius:3px;pointer-events:none;display:none;z-index:6}#bag .hi.ok{background:#fff3;box-shadow:inset 0 0 0 2px #fff}
#bag .hi.no{background:repeating-linear-gradient(45deg,#ea4f3688 0 5px,#ea4f3622 5px 10px);box-shadow:inset 0 0 0 2px #ff7a63}
#bag .ghost{position:absolute;width:48px;height:48px;pointer-events:none;display:none;z-index:9;filter:drop-shadow(0 6px 4px #0008)}
#bag .land{left:4px;top:4px;right:4px;bottom:4px;border-radius:8px;display:none;background:#f9c22b33;border:3px solid var(--yes)}#bag .land.in{display:block}
#bag .land span{position:absolute;left:290px;top:336px;width:140px;height:46px;background:var(--yes);color:#241c26;border-radius:4px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap}
#bag .panel-can{box-shadow:0 0 0 3px var(--yes)}#bag .drag .card{display:none}
#bag .card{display:flex;align-items:center;gap:8px;padding:8px;min-height:60px}#bag .card>div{flex:1}#bag .card>img{width:44px;height:44px;flex:none}
#bag .card button{height:44px;flex:none;display:flex;align-items:center;gap:6px}
#bag h3{margin:0;font:800 17px/1.1 Nunito,sans-serif;display:flex;gap:6px;align-items:center}#bag p{margin:3px 0 0}#bag .lore{font-style:italic;color:#d8c9b0}
#bag .gl{width:20px;height:20px}#bag h3 .gl{width:16px;height:16px}#bag .top .gl{width:24px;height:24px;margin:auto}
#bag .row{display:flex;align-items:center;gap:8px}
#bag .sg{height:44px;min-width:40px;padding:0 9px;display:flex;align-items:center;gap:7px;white-space:nowrap}
#bag .hp{height:44px;padding:0 8px;display:flex;align-items:center}#bag .hp img{width:27px;height:27px;margin:0 -1px}#bag .hp i{position:relative;display:block;width:25px;height:27px}#bag .hp i img{position:absolute;inset:0}#bag .hp .dim{filter:grayscale(1) brightness(.45)}#bag .hp .half{clip-path:inset(0 50% 0 0)}
#bag .list{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;overflow-y:auto;touch-action:pan-y;align-content:start;overscroll-behavior:contain}
#bag .list button{position:relative;height:50px;padding:0;display:grid;place-items:center;touch-action:pan-y}#bag .list img{width:40px;height:40px}#bag .list .miss img{opacity:.38}
#bag .need{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;margin-top:6px}#bag .need div{display:flex;align-items:center;gap:6px;min-width:0}#bag .need span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#bag .need img{width:22px;height:22px}#bag .need .no{color:#ff9b88}
#bag .say{display:none;left:12px;top:56px;min-height:44px;max-width:420px;padding:4px 14px;background:#2e222f;border-radius:4px;align-items:center;z-index:8}
#bag .hits{pointer-events:none;z-index:12}
@media (prefers-reduced-motion:reduce){#bag *{animation:none!important;transition:none!important}}
`;
