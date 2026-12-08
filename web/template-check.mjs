// Renders the sample resume to standalone HTML pages (no browser): every format in its
// own look (<format>.html) and every look on the General format (look-<id>.html), so
// each can be printed to PDF, read back, and pictured (look-check.mjs).
// Run with: npm run check:templates -- <output folder> [a resume payload .json to use instead of the sample]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const out = process.argv[2] || 'template-check-out'
const own = process.argv[3]
mkdirSync(out, { recursive: true })
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })

const item = (fields) => ({ status: 'active', ...fields })
const builtIn = {
  schemaVersion: 5,
  intake: { status: 'complete', basicsVerified: true },
  inventory: {
    basics: {
      fullName: 'Maya Fernandes', email: 'maya.fernandes@example.com', phone: '+91 98765 43210',
      location: 'Pune, India',
      links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/mayaf-demo' }],
    },
    skills: ['Python', 'Postgres', 'Redis', 'Docker'],
    sections: {
      experience: { title: 'Experience', items: [
        item({ id: 'exp_a', company: 'Northwind Labs', title: 'Senior Software Engineer', startDate: 'Mar 2022', endDate: 'Present',
          bullets: ['Designed a ledger service that processes two million payments every day', 'Reduced checkout latency from 900 ms to 210 ms'] }),
        item({ id: 'exp_b', company: 'Blue Harbor Systems', title: 'Software Engineer', startDate: 'Jul 2019', endDate: 'Feb 2022',
          bullets: ['Migrated a monolith to twelve services with no downtime'] }),
      ] },
      projects: { title: 'Projects', items: [
        item({ id: 'proj_a', name: 'QueueLite', technologies: ['Go', 'Redis'], bullets: ['Wrote a lightweight job queue with retries'] }),
      ] },
      education: { title: 'Education', items: [
        item({ id: 'edu_a', institution: 'Coastal Institute of Technology', degree: 'Bachelor of Engineering in Computer Science', startDate: '2015', endDate: '2019', score: 'CGPA 8.4' }),
      ] },
      certifications: { title: 'Certifications and licences', items: [
        item({ id: 'cert_a', title: 'AWS Certified Developer', issuer: 'Amazon Web Services', date: '2023' }),
      ] },
      achievements: { title: 'Achievements', items: [] },
      volunteering: { title: 'Volunteering', items: [] },
      publications: { title: 'Publications', items: [] },
      languages: { title: 'Languages', items: [
        item({ id: 'lang_a', title: 'English', level: 'Fluent' }), item({ id: 'lang_b', title: 'Marathi', level: 'Native', abilities: ['speak', 'read', 'write'] }),
      ] },
    },
  },
  resume: {
    title: '', summary: 'Backend engineer who builds reliable payment systems.',
    includedIds: { experience: ['exp_a', 'exp_b'], projects: ['proj_a'], education: ['edu_a'], certifications: ['cert_a'], languages: ['lang_a', 'lang_b'] },
    sectionOrder: ['experience', 'projects', 'education', 'certifications', 'achievements', 'volunteering', 'publications', 'languages'],
  },
  claims: [],
  personalDetails: { dateOfBirth: '04/09/1997', fatherName: 'Anil Fernandes', nationality: 'Indian' },
  declaration: { include: true, text: 'I hereby declare that the information given above is true to the best of my knowledge and belief.', place: 'Pune' },
}

const sample = own ? JSON.parse(readFileSync(own, 'utf8')) : builtIn

try {
  const { ResumePreview } = await server.ssrLoadModule('/src/components/resume/ResumePreview.tsx')
  const { TEMPLATES } = await server.ssrLoadModule('/src/templates/templates.ts')
  const { LOOKS } = await server.ssrLoadModule('/src/templates/looks.ts')
  // The bundled fonts, pointed at their files so a page opened from disk has them.
  const fontDir = fileURLToPath(new URL('./src/assets/fonts/', import.meta.url))
  const fonts = readFileSync('src/styles/fonts.css', 'utf8').replaceAll('../assets/fonts/', `file://${fontDir}`)
  const css = [fonts, ...['src/styles/tokens.css', 'src/styles/base.css', 'src/styles/app.css'].map((f) => readFileSync(f, 'utf8'))].join('\n')
  const page = (payload) =>
    `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${renderToStaticMarkup(createElement(ResumePreview, { payload }))}</body>`
  for (const t of TEMPLATES) writeFileSync(`${out}/${t.id}.html`, page({ ...sample, templateId: t.id }))
  for (const look of LOOKS) {
    const payload = { ...sample, templateId: 'classic', resume: { ...sample.resume, design: { look: look.id } } }
    writeFileSync(`${out}/look-${look.id}.html`, page(payload))
  }
  writeFileSync(`${out}/expected.json`, JSON.stringify(sample))
  console.log(`wrote ${TEMPLATES.length} format pages and ${LOOKS.length} look pages to ${out}`)
} finally {
  await server.close()
}
