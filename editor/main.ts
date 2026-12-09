import { createViewer } from './viewer'

// The tab editor. Orca hands a bytes editor raw bytes only for files it reads as binary (UTF-16
// today); legacy-encoded text CSVs reach plugins already decoded as UTF-8, so the sidebar panel's
// file picker is the way to open those until Orca passes text files' bytes too.
const viewer = createViewer()

orca.document?.onDidChange((doc) => {
  if (doc.content.kind !== 'bytes') return
  viewer.show(new Uint8Array(doc.content.bytes), doc.fileType ?? 'csv')
})
