/**
 * 表单基础控件：文本域、单行输入、字段块、按钮、互斥芯片组。
 *
 * v0.6.0 升级：
 *  - `TextArea` 改用 `useRef` + `useLayoutEffect([value])`，消除旧版内联 ref 回调在每次渲染时的全表抖动；
 *  - `TextInput` 支持 `onKeyDown` / `inputRef` / `id`（供回车提交与新增聚焦）；
 *  - `Field` 支持 `htmlFor`（有则渲染 `<label htmlFor>`，无则渲染 `<div className={s.label}>` 避免孤立 label）；
 *  - `ChipGroup` 补齐 `role="group"` 与 `aria-label`。
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react'
import s from './panel.module.css'

/** SSR 安全的 layoutEffect（服务端退化为 useEffect，避免 React 告警）。 */
const useIsoLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect

function supportsContentSizing(): boolean {
  if (typeof document === 'undefined') return false
  const probe = document.createElement('textarea')
  probe.style.fieldSizing = 'content'
  return probe.style.fieldSizing === 'content'
}

let contentSizing: boolean | undefined

function fitTextArea(element: HTMLTextAreaElement | null): void {
  if (element === null || contentSizing === true) return
  element.style.height = 'auto'
  const limit = Number.parseFloat(getComputedStyle(element).maxHeight)
  const target = Number.isFinite(limit) ? Math.min(element.scrollHeight, limit) : element.scrollHeight
  element.style.height = `${target}px`
}

export interface TextAreaProps {
  readonly id?: string | undefined
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder: string
  readonly ariaLabel: string
  readonly onKeyDown?: ((event: KeyboardEvent<HTMLTextAreaElement>) => void) | undefined
}

export function TextArea({ id, value, onChange, placeholder, ariaLabel, onKeyDown }: TextAreaProps): ReactNode {
  contentSizing ??= supportsContentSizing()
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useIsoLayoutEffect(() => {
    if (!contentSizing) fitTextArea(ref.current)
  }, [value])

  const dynamic: CSSProperties | undefined = contentSizing ? { fieldSizing: 'content' } : undefined
  return (
    <textarea
      id={id}
      ref={ref}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`${s.input} ${s.textarea}`}
      style={dynamic}
      onKeyDown={onKeyDown}
      onChange={(event) => {
        if (!contentSizing) fitTextArea(event.currentTarget)
        onChange(event.target.value)
      }}
    />
  )
}

export interface TextInputProps {
  readonly id?: string | undefined
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder: string
  readonly ariaLabel: string
  readonly onKeyDown?: ((event: KeyboardEvent<HTMLInputElement>) => void) | undefined
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined
}

export function TextInput({
  id, value, onChange, placeholder, ariaLabel, onKeyDown, inputRef,
}: TextInputProps): ReactNode {
  return (
    <input
      id={id}
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`${s.input} ${s.textInput}`}
      onKeyDown={onKeyDown}
      onChange={event => onChange(event.target.value)}
    />
  )
}

export interface FieldProps {
  readonly label: string
  readonly htmlFor?: string | undefined
  readonly required?: boolean | undefined
  readonly children: ReactNode
}

export function Field({ label, htmlFor, required, children }: FieldProps): ReactNode {
  const mark = required === true ? <span className={s.requiredMark}>*</span> : null
  return (
    <div>
      {htmlFor !== undefined
        ? <label htmlFor={htmlFor} className={s.label}>{label}{mark}</label>
        : <div className={s.label}>{label}{mark}</div>}
      {children}
    </div>
  )
}

export interface SmallButtonProps {
  readonly onClick: () => void
  readonly title: string
  readonly children: ReactNode
  readonly ariaLabel?: string | undefined
  readonly disabled?: boolean | undefined
  readonly className?: string | undefined
  readonly style?: CSSProperties | undefined
}

export function SmallButton({
  onClick, title, children, ariaLabel, disabled, className, style,
}: SmallButtonProps): ReactNode {
  return (
    <button
      type="button"
      className={className === undefined ? s.button : `${s.button} ${className}`}
      style={style}
      title={title}
      aria-label={ariaLabel ?? title}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export interface ChipGroupProps {
  readonly options: readonly (readonly [string, string])[]
  readonly value: string
  readonly onPick: (value: string) => void
  readonly ariaLabel?: string | undefined
}

export function ChipGroup({ options, value, onPick, ariaLabel }: ChipGroupProps): ReactNode {
  return (
    <div className={s.chipRow} role="group" aria-label={ariaLabel}>
      {options.map(([optionValue, text]) => (
        <button
          key={optionValue === '' ? 'none' : optionValue}
          type="button"
          className={value === optionValue ? `${s.chip} ${s.chipActive}` : s.chip}
          aria-pressed={value === optionValue}
          onClick={() => onPick(optionValue)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
