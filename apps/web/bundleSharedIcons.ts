import { loadNodeIcon } from '@iconify/utils/lib/loader/node-loader'
import { transform } from '@svgr/core'
import type { Plugin } from 'vite'

export function bundleSharedIcons(): Plugin {
  return {
    name: 'quillum-shared-icons',
    enforce: 'pre',
    async transform(source, id) {
      if (!id.endsWith('/src/icons/Icon.tsx')) return

      // Vite's normal icon loader serves each glyph as a separate module in development.
      const imports = /^import (\w+) from '~icons\/([^/']+)\/([^']+)'$/gm
      const definitions = await Promise.all([...source.matchAll(imports)].map(async (
        [, name, collection, icon],
      ) => {
        const svg = await loadNodeIcon(collection, icon, { addXmlNs: false, scale: 1.2 })
        if (!svg) throw new Error(`Missing shared icon ${collection}/${icon}`)
        return transform(svg, {
          plugins: ['@svgr/plugin-jsx'],
          jsxRuntime: 'automatic',
          runtimeConfig: false,
          template: ({ componentName, props, jsx }, { tpl }) => tpl`const ${componentName} = (${props}) => ${jsx}`,
        }, { componentName: name })
      }))
      let index = 0
      return { code: source.replace(imports, () => definitions[index++]), map: null }
    },
  }
}
