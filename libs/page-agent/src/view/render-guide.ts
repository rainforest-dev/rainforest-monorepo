import { threeGuide, uiSdkGuide } from './spec';

/**
 * Where a render's `$data` pointers read from. `conversation`: the results of the chat's tool
 * calls, for the page's own assistant. `page`: the results of the calls this page served over
 * WebMCP, for a browser's own agent, which can also hand data in with the render itself.
 */
export type RenderDataSource = 'conversation' | 'page';

const DATA: Record<RenderDataSource, string> = {
  conversation:
    'Data: any value can be { "$data": "<JSON pointer>" } into the results of this conversation\'s tool calls, an array oldest first of { tool, input, output }; "/0/output/results" is the first result\'s results and "/-1/output" the latest result. render and ui_sdk_docs are not in it.',
  page: 'Data: any value can be { "$data": "<JSON pointer>" } into the results of the tool calls this page has answered for you, an array oldest first of { tool, input, output }; "/0/output/results" is the first result\'s results and "/-1/output" the latest result. render and ui_sdk_docs are not in it. Data that came from elsewhere can go in this call\'s data: it joins the end of that array as { tool: "render", output: data }, so "/-1/output" reads it.',
};

/** The render tool's description: what to make, how to build the tree, its data and its parts. */
export function renderGuide(source: RenderDataSource): string {
  return [
    "Make something for the person to see or use, in whatever form fits: an overview, a chart, a timeline, a comparison, a story, a quiz, a small tool, anything. It is drawn on the page with the page's own theme; a new call replaces it.",
    `Build it as a tree. A node is text, a number, or { type, id?, props, children }; id is any name unique in the tree, which keeps that node in place when the tree is drawn again${source === 'conversation' ? ', and lets the person pick it and render_patch change it alone; give one to each part someone may want changed' : ''}. type is a ui-sdk part (below) or a lowercase HTML or SVG tag. props are the part's or element's props as JSON; style takes an object of CSS, and the theme is there as CSS variables (--background, --foreground, --card, --muted, --muted-foreground, --primary, --primary-foreground, --accent, --border, --success, --warning, --info, --destructive, --chart-1 to --chart-5, --radius).`,
    `${DATA[source]} { type: "$each", props: { items: <value> }, children: [node] } repeats its children per item, and inside it { "$item": "<pointer>" } reads the current item and { "$index": true } its position. Point at the data instead of copying values out of it.`,
    'Parts by ui-sdk module. Call ui_sdk_docs with a module name for its composition, usage and styling attributes before using one you do not know.',
    uiSdkGuide(),
    '3D: { type: "Scene", props: { height?: pixels, camera?: { position: [x, y, z], fov }, background?: colour }, children } is a 3D canvas you can place anywhere in the tree. Inside a Scene go only the 3D parts below (and $each); they go nowhere else. A scene has no light until you add one. Positions, rotations and scales are [x, y, z] arrays, rotations in radians; material is { color, metalness, roughness, emissive, emissiveIntensity, opacity, transparent, wireframe }. A colour can be a CSS colour or a theme variable like "var(--chart-1)". Files (Model url, GaussianSplat src, ExtrudedText font) load from this site only, as a path starting with /.',
    threeGuide(),
  ].join('\n');
}
