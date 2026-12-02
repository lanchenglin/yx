import { _decorator, Color, Component, EventTouch, Game, game, Graphics, Label, Node, ResolutionPolicy, UITransform, sys, view } from 'cc';
import { localProgress, ROUTES } from './RelayProgress';
import { createSidebarVisit } from './SidebarVisit';

const { ccclass } = _decorator;
const WIDTH = 390;
const HEIGHT = 844;
const GATES = ['gate-left', 'gate-mid', 'gate-right'] as const;
const NAMES = ['LEFT', 'MIDDLE', 'RIGHT'] as const;
const ZH_NAMES = ['左', '中', '右'] as const;
type Phase = 'playing' | 'won' | 'lost';
type Snapshot = Readonly<{ state: Phase; score: number; station: number; cleared: number; activeGate: typeof GATES[number] | null }>;

// Field-instrument enamel, engraved metal and a single phosphor light.
const ink = new Color('#101b19');
const field = new Color('#192a25');
const rail = new Color('#3b5148');
const steel = new Color('#83978a');
const muted = new Color('#b4c7b9');
const paper = new Color('#f1f2de');
const mint = new Color('#b9ff99');
const reflected = new Color('#466344');
const fault = new Color('#ffc69d');

function element(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const n = new Node(name);
    n.layer = parent.layer;
    n.setPosition(x, y, 0);
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
}

function text(parent: Node, name: string, value: string, x: number, y: number,
    width: number, size: number, color = paper, bold = false, left = false): Label {
    const h = Math.ceil(size * 1.65);
    const n = element(parent, name, x, y, width, h);
    const l = n.addComponent(Label);
    l.overflow = Label.Overflow.CLAMP;
    l.enableWrapText = false;
    l.fontSize = size;
    l.lineHeight = Math.ceil(size * 1.2);
    l.horizontalAlign = left ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    l.color = color;
    l.isBold = bold;
    l.string = value;
    return l;
}

function rect(g: Graphics, x: number, y: number, w: number, h: number, color: Color): void {
    g.fillColor = color;
    g.fillRect(x, y, w, h);
}

function polygon(g: Graphics, color: Color, xy: readonly number[]): void {
    g.fillColor = color;
    g.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
    g.close();
    g.fill();
}

function drawInstrument(g: Graphics): void {
    rect(g, -195, -422, WIDTH, HEIGHT, ink);
    rect(g, -174, 317, 348, 1, rail);
    polygon(g, mint, [-174, 337, -166, 345, -158, 337, -166, 329]);
    polygon(g, ink, [-170, 337, -166, 341, -162, 337, -166, 333]);
    // Engraved cabinet and the contacts behind the three receivers.
    rect(g, -184, -164, 368, 313, rail);
    rect(g, -183, -163, 366, 311, field);
    for (let y = -88; y <= 100; y += 20) {
        for (let x = -165; x <= 165; x += 22) rect(g, x, y, 2, 2, rail);
    }
    for (let x = -160; x < 160; x += 11) rect(g, x, -29, 6, 2, steel);
    rect(g, -183, -162, 366, 58, ink);
    rect(g, -183, -104, 366, 1, rail);
    rect(g, -172, 111, 344, 1, rail);
    rect(g, -174, -321, 348, 1, rail);
    for (let i = 0; i < 31; i++) rect(g, -173 + 4 * i, -338, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 10 : 5, steel);
}

function drawGate(g: Graphics, lit: boolean): void {
    g.clear();
    const trim = lit ? mint : steel;
    // Each arch is layered from its cast outer shell to its inlaid pulse crystal.
    polygon(g, rail, [-49,-48, -39,-38, 39,-38, 49,-48, 40,-53, -40,-53]);
    polygon(g, trim, [-40,-39, -40,37, -23,60, 23,60, 40,37, 40,-39]);
    polygon(g, lit ? reflected : rail, [-37,-39, -37,36, -21,56, 21,56, 37,36, 37,-39]);
    polygon(g, trim, [-28,-39, -28,29, -15,47, 15,47, 28,29, 28,-39]);
    polygon(g, ink, [-25,-39, -25,28, -13,44, 13,44, 25,28, 25,-39]);
    for (const x of [-35, 31]) {
        rect(g, x, -31, 4, 36, field);
        rect(g, x, 11, 4, 10, trim);
    }
    polygon(g, trim, [0,29, 14,6, 0,-17, -14,6]);
    polygon(g, lit ? reflected : field, [0,17, 6,6, 0,-5, -6,6]);
    rect(g, -44, -46, 88, 3, trim);
    if (lit) {
        // A second shape cue, not just a color change.
        polygon(g, mint, [-7,80, 7,80, 0,70]);
        rect(g, -42, -87, 84, 24, mint);
    } else {
        rect(g, -42, -87, 84, 24, rail);
    }
}

@ccclass('EchoGates')
export class EchoGates extends Component {
    private board: Node | null = null;
    private finger: number | null = null;
    private hidden = false;
    private recheckSidebar?: () => void;
    private readonly sidebar = createSidebarVisit();
    private snapshot: Snapshot = Object.freeze({ state: 'playing', score: 0, station: 1, cleared: 0, activeGate: 'gate-mid' });

    /** Optional probe on the Canvas component. Only frozen primitive values leave the game. */
    public getSnapshot(): Snapshot { return this.snapshot; }

    protected onLoad(): void {
        view.setDesignResolutionSize(WIDTH, HEIGHT, ResolutionPolicy.SHOW_ALL);
        const board = element(this.node, 'EchoField', 0, 0, WIDTH, HEIGHT);
        this.board = board;
        drawInstrument(board.addComponent(Graphics));
        const zh = /^zh(?:-|_|$)/i.test(sys.languageCode || sys.language);
        const words = (en: string, cn: string) => zh ? cn : en;
        const progress = localProgress({ getItem: k => sys.localStorage.getItem(k), setItem: (k, v) => sys.localStorage.setItem(k, v) });
        text(board, 'maker', 'SIGNAL WORKS   /   FIELD INSTRUMENT', -37, 337, 221, 11, mint, true, true);
        text(board, 'serial', 'Nº  03', 146, 337, 56, 13, muted, true);
        text(board, 'title', words('Echo Gates', '回声闸门'), 0, 264, 350, 52, paper, true, true);
        text(board, 'subtitle', words('BEACON RELAY SYSTEM', '信标接力系统'), -65, 211, 218, 14, muted, true, true);
        const stationLabel = text(board, 'station', '', -66, 130, 211, 12, muted, true, true);
        text(board, 'channel', words('3 CHANNELS', '三座闸门'), 125, 130, 96, 11, muted);

        let score = 0;
        let state: Phase = 'playing';
        // Cocos converts a release outside the original target into TOUCH_CANCEL.
        // Claim one finger at a time across both the gates and restart control.
        const bindTap = (target: Node, tap: () => void): void => {
            target.on(Node.EventType.TOUCH_START, (ev: EventTouch) => {
                if (!this.hidden && this.finger === null) this.finger = ev.getID();
            });
            target.on(Node.EventType.TOUCH_CANCEL, (ev: EventTouch) => {
                if (ev.getID() === this.finger) this.finger = null;
            });
            target.on(Node.EventType.TOUCH_END, (ev: EventTouch) => {
                if (this.hidden || this.finger === null || ev.getID() !== this.finger) return;
                this.finger = null;
                tap();
            });
        };

        const gates = GATES.map((name, index) => {
            const n = element(board, name, (index - 1) * 115, 0, 108, 180);
            const art = n.addComponent(Graphics);
            const caption = text(n, 'name', zh ? ZH_NAMES[index] : NAMES[index], 0, -75, 82, 15, paper, true);
            bindTap(n, () => {
                if (state !== 'playing') return;
                const route = ROUTES[progress.station];
                if (index !== route[score]) state = 'lost';
                else if (++score === route.length) { state = 'won'; progress.clearStation(); }
                render();
            });
            return { art, caption };
        });

        text(board, 'score-caption', words('SCORE','得分'), -141, -134, 64, 12, muted, true);
        const scoreLabel = text(board, 'score', '', -90, -134, 36, 25, paper, true);
        const pips = element(board, 'relay-steps', 0, -134, 64, 16).addComponent(Graphics);
        text(board, 'state-caption', words('STATE','状态'), 65, -134, 49, 12, muted, true);
        const stateLabel = text(board, 'state', '', 131, -134, 91, 20, paper, true);
        const message = text(board, 'message', '', 0, -190, 354, 17);
        const restart = element(board, 'restart', 0, -235, 184, 56);
        const buttonArt = restart.addComponent(Graphics);
        rect(buttonArt, -92, -28, 184, 56, muted);
        rect(buttonArt, -90, -26, 180, 52, field);
        text(restart, 'caption', words('Restart relay', '本关重开'), 0, 0, 178, 18, paper, true);
        text(board, 'imprint', 'SW   /   SERIES 03', 115, -338, 118, 11, muted, true);

        // The two optional actions share a row but never overlap. Web has no sidebar entry.
        const next = element(board, 'next-station', -90, -290, 150, 46);
        rect(next.addComponent(Graphics), -75, -23, 150, 46, reflected);
        const nextLabel = text(next, 'caption', '', 0, 0, 145, 16, paper, true);
        const side = element(board, 'sidebar-visit', 90, -290, 150, 46);
        rect(side.addComponent(Graphics), -75, -23, 150, 46, rail);
        text(side, 'caption', words('Sidebar', '去侧边栏'), 0, 0, 145, 16, paper, true);
        side.active = false;
        this.recheckSidebar = () => {
            side.active = false;
            void this.sidebar.check().then(available => { if (side.isValid && !this.hidden) side.active = available; });
        };
        bindTap(side, () => {
            void this.sidebar.open().then(result => {
                if (side.isValid && (result === 'failed' || result === 'unavailable')) side.active = false;
            });
        });

        const render = (): void => {
            const route = ROUTES[progress.station];
            const active = state === 'playing' ? route[score] : -1;
            stationLabel.string = `${words('STATION', '站点')} ${progress.station + 1} / ${ROUTES.length}`;
            next.active = progress.cleared > progress.station;
            nextLabel.string = progress.station + 1 === ROUTES.length ? words('First station', '返回首站') : words('Next station', '前往下一站');
            gates.forEach(({ art, caption }, index) => {
                drawGate(art, active === index);
                caption.color = active === index ? ink : paper;
            });
            scoreLabel.string = String(score);
            stateLabel.string = zh ? {playing:'接力中',won:'完成',lost:'中断'}[state] : state;
            stateLabel.color = state === 'lost' ? fault : state === 'won' ? mint : paper;
            message.string = state === 'won' ? words('Signal delivered. Station cleared!', '信号已送达，本站完成！')
                : state === 'lost' ? words('Signal lost. Restart to reconnect.', '信号中断，重开后再试一次。')
                : words(`Tap the lit gate: ${NAMES[active]}.`, `点击亮起的${ZH_NAMES[active]}门。`);
            pips.clear();
            for (let i = 0; i < route.length; i++) rect(pips, (i - (route.length - 1) / 2) * 11 - 4, -3, 8, 6, i < score ? mint : rail);
            this.snapshot = Object.freeze({ state, score, station:progress.station + 1, cleared:progress.cleared, activeGate: state === 'playing' ? GATES[active] : null });
        };
        bindTap(next, () => { if (progress.advance()) { score = 0; state = 'playing'; render(); } });
        bindTap(restart, () => { score = 0; state = 'playing'; render(); });
        render();
    }

    private onHide(): void { this.hidden = true; this.finger = null; }
    private onShow(): void { this.hidden = false; this.finger = null; this.recheckSidebar?.(); }
    protected onEnable(): void {
        this.onShow();
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        if (this.board) this.board.active = true;
    }
    protected onDisable(): void {
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        this.onHide();
        if (this.board) this.board.active = false;
    }
    protected onDestroy(): void { this.sidebar.dispose(); this.board?.destroy(); }
}
