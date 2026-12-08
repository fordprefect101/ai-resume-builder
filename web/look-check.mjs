// Prints every page made by check:templates to PDF in a real browser and checks what a
// screening tool would get back from it:
//   - page count: the sample resume fits on one page in every format and look;
//   - reading order: text read top to bottom, left to right (the way simple screening
//     tools read a PDF) comes out in the page's own order: name, then each heading with
//     its entries and bullets. Side-column looks are expected to fail this; they are
//     reported as a warning (the Design tab says so too) and never chosen automatically.
// With a second folder it also saves a picture of each page (the gallery pictures).
// Run with: npm run check:looks -- <pages folder from check:templates> [pictures folder]
import { mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const dir = process.argv[2]
const pictures = process.argv[3]
if (!dir) {
  console.error('usage: npm run check:looks -- <pages folder> [pictures folder]')
  process.exit(2)
}
if (pictures) mkdirSync(pictures, { recursive: true })

// Letters and digits only: PDFs differ in where they put spaces (with letter spacing,
// Chrome on Linux writes each letter of a heading as its own piece of text).
const norm = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '')
const firstWords = (text, n) => norm(text.split(/\s+/).slice(0, n).join(' '))

/** Text of a PDF read line by line from the top, each line left to right. */
async function readPdf(bytes) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise
  const lines = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent()
    const rows = new Map()
    for (const item of content.items) {
      if (!item.str?.trim()) continue
      const y = Math.round(item.transform[5] / 3) * 3
      if (!rows.has(y)) rows.set(y, [])
      rows.get(y).push(item)
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      lines.push(rows.get(y).sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(' '))
    }
  }
  return { pages: pdf.numPages, text: norm(lines.join(' ')) }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
const results = []
let failed = 0
try {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.html')).sort()) {
    await page.goto(`file://${resolve(dir, file)}`)
    await page.evaluate(() => document.fonts.ready)
    const { columns, expected } = await page.evaluate(() => {
      const paper = document.querySelector('.resume-paper')
      const parts = paper.querySelectorAll('h1, h2, .resume-item-heading strong, .resume-item li')
      return {
        columns: paper.getAttribute('data-columns') || 'one',
        expected: [...parts].map((el) => el.textContent.trim()).filter(Boolean),
      }
    })
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
    const { pages, text } = await readPdf(pdf)
    // Each expected piece must be found after the one before it.
    let at = 0
    let outOfOrder = null
    for (const piece of expected) {
      const words = firstWords(piece, 6)
      const found = text.indexOf(words, at)
      if (found < 0) {
        outOfOrder = piece
        break
      }
      at = found + words.length
    }
    const name = file.replace('.html', '')
    const problems = []
    if (pages > 1) problems.push(`${pages} pages`)
    if (outOfOrder) problems.push(`reads out of order at "${outOfOrder.slice(0, 40)}"`)
    const sideColumn = columns !== 'one'
    const status = problems.length === 0 ? 'PASS' : sideColumn && !problems.some((p) => p.includes('pages')) ? 'WARN' : 'FAIL'
    if (status === 'FAIL') failed++
    results.push(`${status}  ${name}${problems.length ? `  (${problems.join('; ')})` : ''}${status === 'WARN' ? '  side column, expected' : ''}`)
    if (pictures) {
      await page.setViewportSize({ width: 794, height: 1123 })
      await page.locator('.resume-paper').screenshot({ path: join(pictures, `${name}.png`) })
    }
  }
} finally {
  await browser.close()
}
for (const line of results) console.log(line)
console.log(`\n${results.length - failed}/${results.length} pages read back cleanly${pictures ? `; pictures in ${pictures}` : ''}`)
process.exit(failed ? 1 : 0)
