/* Claude in Folio, parent side of the page actor: FolioClaude.sys.mjs talks to pages through it (sendQuery). Pages
 * never send anything on their own. */
export class FolioClaudeParent extends JSWindowActorParent {}
