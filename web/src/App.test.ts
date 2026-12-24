import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.svelte'
import { AppState } from './state/appState.svelte'
import { Settings } from './state/settings.svelte'

const el = <T extends Element>(selector: string) => document.querySelector<T>(selector)!

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('App — on a phone', () => {
  let app: Record<string, unknown>

  beforeEach(async () => {
    localStorage.clear()
    localStorage.setItem('noveditor:onboarded:v1', '1')
    const writer = new AppState()
    await writer.init()
    await writer.createNovel()
    writer.title = '雨の駅'
    writer.body = '傘を二本持った人が立っている。'
    await writer.saveNow()
    await writer.createEpisode()

    // jsdom has neither a viewport nor modal dialogs.
    window.matchMedia = () => Object.assign(new EventTarget(), { matches: false }) as unknown as MediaQueryList
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
    app = mount(App, { target: document.body, props: { settings: new Settings() } })
    await vi.waitFor(() => expect(el('.body')).not.toBeNull())
  })
  afterEach(() => unmount(app))

  it('finds a 話 from the header without a keyboard, keeping what was just written', async () => {
    type(el<HTMLTextAreaElement>('.body'), '書きかけの文。')
    const list = el<HTMLButtonElement>('[aria-controls="novel-sidebar"]')
    list.click() // the list is open, over the text
    el<HTMLButtonElement>('header [aria-label="検索と操作"]').click()
    await vi.waitFor(() => expect(el('dialog .query')).not.toBeNull())
    type(el<HTMLInputElement>('dialog .query'), '傘を')
    await vi.waitFor(() => expect(el('dialog .hit')).not.toBeNull())
    el<HTMLButtonElement>('dialog .hit').click()

    await vi.waitFor(() => expect(el<HTMLInputElement>('.title').value).toBe('雨の駅'))
    expect(list.getAttribute('aria-expanded')).toBe('false') // or the 話 would sit behind the list
    expect(JSON.stringify(localStorage)).toContain('書きかけの文。')
  })

  it('says where the 前書き goes on a site without a field for it, once there is one', async () => {
    const openExport = async () => {
      el<HTMLButtonElement>('header [aria-label="エクスポート"]').click()
      await vi.waitFor(() => expect(el('dialog .hint')).not.toBeNull())
      return el('dialog .hint').textContent
    }
    expect(await openExport()).not.toContain('前書き')
    el<HTMLButtonElement>('dialog [aria-label="エクスポートを閉じる"]').click()
    await vi.waitFor(() => expect(el('dialog')).toBeNull())

    el<HTMLButtonElement>('.note-add').click()
    await vi.waitFor(() => expect(el('.note-area')).not.toBeNull())
    type(el<HTMLTextAreaElement>('.note-area'), '毎週更新します。')
    expect(await openExport()).toContain('前書きと後書きの欄はない')
  })
})
