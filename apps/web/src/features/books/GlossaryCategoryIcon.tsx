/* eslint-disable react-refresh/only-export-components -- static generated icon registry */
import { lazy, Suspense, type ComponentType, type SVGProps } from 'react'
import { Icon, type IconName } from '../../icons/Icon'
import type { GlossaryCategory } from './GlossaryTypes'

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

function FallbackIcon({ className }: SVGProps<SVGSVGElement>) {
  return <Icon name="notebook-light" className={className} />
}

function loadGameIcon(load: () => Promise<{ default: IconComponent }>) {
  return lazy(() => load().catch(() => ({ default: FallbackIcon })))
}

const glossaryGameIcons: Record<string, ReturnType<typeof loadGameIcon>> = {
  'game-icons:anvil': loadGameIcon(() => import('~icons/game-icons/anvil')),
  'game-icons:anchor': loadGameIcon(() => import('~icons/game-icons/anchor')),
  'game-icons:ancient-sword': loadGameIcon(() => import('~icons/game-icons/ancient-sword')),
  'game-icons:angel-wings': loadGameIcon(() => import('~icons/game-icons/angel-wings')),
  'game-icons:archer': loadGameIcon(() => import('~icons/game-icons/archer')),
  'game-icons:arena': loadGameIcon(() => import('~icons/game-icons/arena')),
  'game-icons:archive-register': loadGameIcon(() => import('~icons/game-icons/archive-register')),
  'game-icons:armor-vest': loadGameIcon(() => import('~icons/game-icons/armor-vest')),
  'game-icons:axe-in-stump': loadGameIcon(() => import('~icons/game-icons/axe-in-stump')),
  'game-icons:backpack': loadGameIcon(() => import('~icons/game-icons/backpack')),
  'game-icons:barbed-sun': loadGameIcon(() => import('~icons/game-icons/barbed-sun')),
  'game-icons:barn-owl': loadGameIcon(() => import('~icons/game-icons/barn-owl')),
  'game-icons:barracks-tent': loadGameIcon(() => import('~icons/game-icons/barracks-tent')),
  'game-icons:bear-head': loadGameIcon(() => import('~icons/game-icons/bear-head')),
  'game-icons:beast-eye': loadGameIcon(() => import('~icons/game-icons/beast-eye')),
  'game-icons:birch-trees': loadGameIcon(() => import('~icons/game-icons/birch-trees')),
  'game-icons:bird-house': loadGameIcon(() => import('~icons/game-icons/bird-house')),
  'game-icons:black-book': loadGameIcon(() => import('~icons/game-icons/black-book')),
  'game-icons:black-knight-helm': loadGameIcon(() => import('~icons/game-icons/black-knight-helm')),
  'game-icons:bone-knife': loadGameIcon(() => import('~icons/game-icons/bone-knife')),
  'game-icons:bonsai-tree': loadGameIcon(() => import('~icons/game-icons/bonsai-tree')),
  'game-icons:book-cover': loadGameIcon(() => import('~icons/game-icons/book-cover')),
  'game-icons:bookmark': loadGameIcon(() => import('~icons/game-icons/bookmark')),
  'game-icons:boot-prints': loadGameIcon(() => import('~icons/game-icons/boot-prints')),
  'game-icons:bow-arrow': loadGameIcon(() => import('~icons/game-icons/bow-arrow')),
  'game-icons:brain': loadGameIcon(() => import('~icons/game-icons/brain')),
  'game-icons:bridge': loadGameIcon(() => import('~icons/game-icons/bridge')),
  'game-icons:broadsword': loadGameIcon(() => import('~icons/game-icons/broadsword')),
  'game-icons:bullseye': loadGameIcon(() => import('~icons/game-icons/bullseye')),
  'game-icons:campfire': loadGameIcon(() => import('~icons/game-icons/campfire')),
  'game-icons:camping-tent': loadGameIcon(() => import('~icons/game-icons/camping-tent')),
  'game-icons:candle-light': loadGameIcon(() => import('~icons/game-icons/candle-light')),
  'game-icons:castle': loadGameIcon(() => import('~icons/game-icons/castle')),
  'game-icons:castle-ruins': loadGameIcon(() => import('~icons/game-icons/castle-ruins')),
  'game-icons:cat': loadGameIcon(() => import('~icons/game-icons/cat')),
  'game-icons:cave-entrance': loadGameIcon(() => import('~icons/game-icons/cave-entrance')),
  'game-icons:cauldron': loadGameIcon(() => import('~icons/game-icons/cauldron')),
  'game-icons:centurion-helmet': loadGameIcon(() => import('~icons/game-icons/centurion-helmet')),
  'game-icons:chained-heart': loadGameIcon(() => import('~icons/game-icons/chained-heart')),
  'game-icons:chest': loadGameIcon(() => import('~icons/game-icons/chest')),
  'game-icons:chess-bishop': loadGameIcon(() => import('~icons/game-icons/chess-bishop')),
  'game-icons:chess-king': loadGameIcon(() => import('~icons/game-icons/chess-king')),
  'game-icons:chess-knight': loadGameIcon(() => import('~icons/game-icons/chess-knight')),
  'game-icons:chess-pawn': loadGameIcon(() => import('~icons/game-icons/chess-pawn')),
  'game-icons:chess-queen': loadGameIcon(() => import('~icons/game-icons/chess-queen')),
  'game-icons:chess-rook': loadGameIcon(() => import('~icons/game-icons/chess-rook')),
  'game-icons:cloak': loadGameIcon(() => import('~icons/game-icons/cloak')),
  'game-icons:clock-tower': loadGameIcon(() => import('~icons/game-icons/clock-tower')),
  'game-icons:closed-doors': loadGameIcon(() => import('~icons/game-icons/closed-doors')),
  'game-icons:coins': loadGameIcon(() => import('~icons/game-icons/coins')),
  'game-icons:coins-pile': loadGameIcon(() => import('~icons/game-icons/coins-pile')),
  'game-icons:compass': loadGameIcon(() => import('~icons/game-icons/compass')),
  'game-icons:crossbow': loadGameIcon(() => import('~icons/game-icons/crossbow')),
  'game-icons:crossed-axes': loadGameIcon(() => import('~icons/game-icons/crossed-axes')),
  'game-icons:crossed-bones': loadGameIcon(() => import('~icons/game-icons/crossed-bones')),
  'game-icons:crossed-swords': loadGameIcon(() => import('~icons/game-icons/crossed-swords')),
  'game-icons:crystal-ball': loadGameIcon(() => import('~icons/game-icons/crystal-ball')),
  'game-icons:crystal-cluster': loadGameIcon(() => import('~icons/game-icons/crystal-cluster')),
  'game-icons:crystal-eye': loadGameIcon(() => import('~icons/game-icons/crystal-eye')),
  'game-icons:crystal-wand': loadGameIcon(() => import('~icons/game-icons/crystal-wand')),
  'game-icons:crown': loadGameIcon(() => import('~icons/game-icons/crown')),
  'game-icons:crowned-skull': loadGameIcon(() => import('~icons/game-icons/crowned-skull')),
  'game-icons:dagger-rose': loadGameIcon(() => import('~icons/game-icons/dagger-rose')),
  'game-icons:daggers': loadGameIcon(() => import('~icons/game-icons/daggers')),
  'game-icons:deer-head': loadGameIcon(() => import('~icons/game-icons/deer-head')),
  'game-icons:desert': loadGameIcon(() => import('~icons/game-icons/desert')),
  'game-icons:desert-camp': loadGameIcon(() => import('~icons/game-icons/desert-camp')),
  'game-icons:diamond-ring': loadGameIcon(() => import('~icons/game-icons/diamond-ring')),
  'game-icons:drakkar': loadGameIcon(() => import('~icons/game-icons/drakkar')),
  'game-icons:dragon-head': loadGameIcon(() => import('~icons/game-icons/dragon-head')),
  'game-icons:dragon-spiral': loadGameIcon(() => import('~icons/game-icons/dragon-spiral')),
  'game-icons:dungeon-gate': loadGameIcon(() => import('~icons/game-icons/dungeon-gate')),
  'game-icons:dwarf-helmet': loadGameIcon(() => import('~icons/game-icons/dwarf-helmet')),
  'game-icons:eagle-emblem': loadGameIcon(() => import('~icons/game-icons/eagle-emblem')),
  'game-icons:earth-africa-europe': loadGameIcon(() => import('~icons/game-icons/earth-africa-europe')),
  'game-icons:elf-helmet': loadGameIcon(() => import('~icons/game-icons/elf-helmet')),
  'game-icons:emerald': loadGameIcon(() => import('~icons/game-icons/emerald')),
  'game-icons:ember-shot': loadGameIcon(() => import('~icons/game-icons/ember-shot')),
  'game-icons:fairy-wand': loadGameIcon(() => import('~icons/game-icons/fairy-wand')),
  'game-icons:farm-tractor': loadGameIcon(() => import('~icons/game-icons/farm-tractor')),
  'game-icons:feather': loadGameIcon(() => import('~icons/game-icons/feather')),
  'game-icons:fishing-boat': loadGameIcon(() => import('~icons/game-icons/fishing-boat')),
  'game-icons:flamingo': loadGameIcon(() => import('~icons/game-icons/flamingo')),
  'game-icons:forest': loadGameIcon(() => import('~icons/game-icons/forest')),
  'game-icons:fox-head': loadGameIcon(() => import('~icons/game-icons/fox-head')),
  'game-icons:frog': loadGameIcon(() => import('~icons/game-icons/frog')),
  'game-icons:gate': loadGameIcon(() => import('~icons/game-icons/gate')),
  'game-icons:gear-hammer': loadGameIcon(() => import('~icons/game-icons/gear-hammer')),
  'game-icons:gem-chain': loadGameIcon(() => import('~icons/game-icons/gem-chain')),
  'game-icons:ghost': loadGameIcon(() => import('~icons/game-icons/ghost')),
  'game-icons:globe': loadGameIcon(() => import('~icons/game-icons/globe')),
  'game-icons:goblin-head': loadGameIcon(() => import('~icons/game-icons/goblin-head')),
  'game-icons:gold-shell': loadGameIcon(() => import('~icons/game-icons/gold-shell')),
  'game-icons:greek-temple': loadGameIcon(() => import('~icons/game-icons/greek-temple')),
  'game-icons:griffin-symbol': loadGameIcon(() => import('~icons/game-icons/griffin-symbol')),
  'game-icons:hammer-drop': loadGameIcon(() => import('~icons/game-icons/hammer-drop')),
  'game-icons:hammer-sickle': loadGameIcon(() => import('~icons/game-icons/hammer-sickle')),
  'game-icons:helmet-head-shot': loadGameIcon(() => import('~icons/game-icons/helmet-head-shot')),
  'game-icons:heraldic-sun': loadGameIcon(() => import('~icons/game-icons/heraldic-sun')),
  'game-icons:hood': loadGameIcon(() => import('~icons/game-icons/hood')),
  'game-icons:horse-head': loadGameIcon(() => import('~icons/game-icons/horse-head')),
  'game-icons:hourglass': loadGameIcon(() => import('~icons/game-icons/hourglass')),
  'game-icons:house': loadGameIcon(() => import('~icons/game-icons/house')),
  'game-icons:ink-swirl': loadGameIcon(() => import('~icons/game-icons/ink-swirl')),
  'game-icons:island': loadGameIcon(() => import('~icons/game-icons/island')),
  'game-icons:key': loadGameIcon(() => import('~icons/game-icons/key')),
  'game-icons:king': loadGameIcon(() => import('~icons/game-icons/king')),
  'game-icons:knight-banner': loadGameIcon(() => import('~icons/game-icons/knight-banner')),
  'game-icons:lantern': loadGameIcon(() => import('~icons/game-icons/lantern')),
  'game-icons:leaf-swirl': loadGameIcon(() => import('~icons/game-icons/leaf-swirl')),
  'game-icons:lighthouse': loadGameIcon(() => import('~icons/game-icons/lighthouse')),
  'game-icons:lion': loadGameIcon(() => import('~icons/game-icons/lion')),
  'game-icons:locked-fortress': loadGameIcon(() => import('~icons/game-icons/locked-fortress')),
  'game-icons:locked-chest': loadGameIcon(() => import('~icons/game-icons/locked-chest')),
  'game-icons:magic-gate': loadGameIcon(() => import('~icons/game-icons/magic-gate')),
  'game-icons:magic-lamp': loadGameIcon(() => import('~icons/game-icons/magic-lamp')),
  'game-icons:maple-leaf': loadGameIcon(() => import('~icons/game-icons/maple-leaf')),
  'game-icons:moon': loadGameIcon(() => import('~icons/game-icons/moon')),
  'game-icons:mountain-cave': loadGameIcon(() => import('~icons/game-icons/mountain-cave')),
  'game-icons:mountains': loadGameIcon(() => import('~icons/game-icons/mountains')),
  'game-icons:mushroom-house': loadGameIcon(() => import('~icons/game-icons/mushroom-house')),
  'game-icons:oak': loadGameIcon(() => import('~icons/game-icons/oak')),
  'game-icons:oak-leaf': loadGameIcon(() => import('~icons/game-icons/oak-leaf')),
  'game-icons:old-king': loadGameIcon(() => import('~icons/game-icons/old-king')),
  'game-icons:open-book': loadGameIcon(() => import('~icons/game-icons/open-book')),
  'game-icons:owl': loadGameIcon(() => import('~icons/game-icons/owl')),
  'game-icons:paw-heart': loadGameIcon(() => import('~icons/game-icons/paw-heart')),
  'game-icons:pine-tree': loadGameIcon(() => import('~icons/game-icons/pine-tree')),
  'game-icons:pirate-flag': loadGameIcon(() => import('~icons/game-icons/pirate-flag')),
  'game-icons:planet-core': loadGameIcon(() => import('~icons/game-icons/planet-core')),
  'game-icons:potion-ball': loadGameIcon(() => import('~icons/game-icons/potion-ball')),
  'game-icons:rabbit-head': loadGameIcon(() => import('~icons/game-icons/rabbit-head')),
  'game-icons:raven': loadGameIcon(() => import('~icons/game-icons/raven')),
  'game-icons:ring': loadGameIcon(() => import('~icons/game-icons/ring')),
  'game-icons:road': loadGameIcon(() => import('~icons/game-icons/road')),
  'game-icons:rose': loadGameIcon(() => import('~icons/game-icons/rose')),
  'game-icons:round-table': loadGameIcon(() => import('~icons/game-icons/round-table')),
  'game-icons:rune-stone': loadGameIcon(() => import('~icons/game-icons/rune-stone')),
  'game-icons:cargo-ship': loadGameIcon(() => import('~icons/game-icons/cargo-ship')),
  'game-icons:scroll-unfurled': loadGameIcon(() => import('~icons/game-icons/scroll-unfurled')),
  'game-icons:seagull': loadGameIcon(() => import('~icons/game-icons/seagull')),
  'game-icons:shield': loadGameIcon(() => import('~icons/game-icons/shield')),
  'game-icons:snake': loadGameIcon(() => import('~icons/game-icons/snake')),
  'game-icons:snowflake-1': loadGameIcon(() => import('~icons/game-icons/snowflake-1')),
  'game-icons:spear-hook': loadGameIcon(() => import('~icons/game-icons/spear-hook')),
  'game-icons:spider-web': loadGameIcon(() => import('~icons/game-icons/spider-web')),
  'game-icons:spiral-shell': loadGameIcon(() => import('~icons/game-icons/spiral-shell')),
  'game-icons:star-swirl': loadGameIcon(() => import('~icons/game-icons/star-swirl')),
  'game-icons:stone-tower': loadGameIcon(() => import('~icons/game-icons/stone-tower')),
  'game-icons:sun': loadGameIcon(() => import('~icons/game-icons/sun')),
  'game-icons:sword-brandish': loadGameIcon(() => import('~icons/game-icons/sword-brandish')),
  'game-icons:sword-spade': loadGameIcon(() => import('~icons/game-icons/sword-spade')),
  'game-icons:tentacles-skull': loadGameIcon(() => import('~icons/game-icons/tentacles-skull')),
  'game-icons:tower-flag': loadGameIcon(() => import('~icons/game-icons/tower-flag')),
  'game-icons:treasure-map': loadGameIcon(() => import('~icons/game-icons/treasure-map')),
  'game-icons:tree-branch': loadGameIcon(() => import('~icons/game-icons/tree-branch')),
  'game-icons:treehouse': loadGameIcon(() => import('~icons/game-icons/treehouse')),
  'game-icons:tribal-mask': loadGameIcon(() => import('~icons/game-icons/tribal-mask')),
  'game-icons:tropical-fish': loadGameIcon(() => import('~icons/game-icons/tropical-fish')),
  'game-icons:unicorn': loadGameIcon(() => import('~icons/game-icons/unicorn')),
  'game-icons:village': loadGameIcon(() => import('~icons/game-icons/village')),
  'game-icons:waterfall': loadGameIcon(() => import('~icons/game-icons/waterfall')),
  'game-icons:warlock-eye': loadGameIcon(() => import('~icons/game-icons/warlock-eye')),
  'game-icons:wolf-head': loadGameIcon(() => import('~icons/game-icons/wolf-head')),
  'game-icons:wooden-sign': loadGameIcon(() => import('~icons/game-icons/wooden-sign')),
  'game-icons:wyvern': loadGameIcon(() => import('~icons/game-icons/wyvern')),
}

export const glossaryGameIconIds = Object.keys(glossaryGameIcons)

export function GlossaryGameIcon({ name, className }: { name: string; className?: string }) {
  const GameIcon = glossaryGameIcons[name]
  const fallback = <FallbackIcon className={className} />
  return GameIcon ? (
    <Suspense fallback={fallback}>
      <GameIcon className={className} aria-hidden="true" />
    </Suspense>
  ) : fallback
}

const systemIcons: Record<string, IconName> = {
  characters: 'user-light',
  places: 'map-point-light',
  races: 'cat-light',
  organizations: 'buildings-light',
  items: 'sledgehammer-light',
  flora: 'leaf-light',
  fauna: 'paw-light',
}

export function GlossaryCategoryIcon({
  category,
  className,
}: {
  category: Pick<GlossaryCategory, 'systemKey' | 'icon'>
  className?: string
}) {
  if (category.systemKey) {
    return <Icon name={systemIcons[category.systemKey] ?? 'notebook-light'} className={className} />
  }
  return <GlossaryGameIcon name={category.icon} className={className} />
}
