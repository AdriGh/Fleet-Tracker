import { Icon } from './Icon'

type SortHeaderProps<K extends string> = {
  label: string
  sortKey: K
  sort: { key: K; dir: 'asc' | 'desc' }
  onSort: (k: K) => void
  align?: 'left' | 'center' | 'right'
  className?: string
}

/** <th scope="col" aria-sort> con un botón que ordena: mono de 12 px y flecha de 16 px. */
export function SortHeader<K extends string>({
  label, sortKey, sort, onSort, align = 'left', className,
}: SortHeaderProps<K>) {
  const active = sort.key === sortKey
  const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  const cls = [align === 'right' ? 'num' : align === 'center' ? 'center' : '', className ?? '']
    .filter(Boolean).join(' ')
  return (
    <th scope="col" aria-sort={ariaSort} className={cls || undefined}>
      <button type="button" className="ck-sort" onClick={() => onSort(sortKey)}>
        {label}
        <span className="ck-sort-glyph" aria-hidden="true">
          <Icon name={active && sort.dir === 'desc' ? 'arrowDown' : 'arrowUp'} size={16} />
        </span>
      </button>
    </th>
  )
}
