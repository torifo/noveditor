import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppState } from './appState.svelte'
import { SAMPLE_NOVEL_ID } from './sampleNovel'

/** Start the app on the current storage — what the writer finds after closing and reopening it. */
async function open(): Promise<AppState> {
  const app = new AppState()
  await app.init()
  return app
}

async function openWithNovel(body = ''): Promise<AppState> {
  const app = await open()
  await app.createNovel()
  type(app, body)
  await app.saveNow()
  return app
}

function type(app: AppState, body: string): void {
  app.body = body
  app.markEdited()
}

function storageIsFull(): void {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
}

describe('AppState — written text is never lost', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('saves while the writer keeps typing without a pause', async () => {
    const app = await openWithNovel()
    vi.useFakeTimers()
    for (let i = 1; i <= 20; i++) {
      type(app, 'あ'.repeat(i))
      await vi.advanceTimersByTimeAsync(200)
    }
    vi.useRealTimers()
    expect((await open()).body.length).toBeGreaterThanOrEqual(14)
  })

  it('has written the text before the first await, so closing the page keeps it', async () => {
    const app = await openWithNovel()
    type(app, '閉じる直前の文。')
    void app.persistPending()
    expect(localStorage.getItem(`noveditor:episode:${app.currentEpisodeId}`)).toContain('閉じる直前の文。')
  })

  it('stays on the 話 when it could not be saved, and saves it once there is room', async () => {
    const app = await openWithNovel('一話')
    await app.createEpisode()
    const [first, second] = app.episodes.map((e) => e.id)
    storageIsFull()
    type(app, '保存できない間に書いた文。')
    await app.openEpisode(first)
    await app.createNovel()
    expect(app.currentEpisodeId).toBe(second)
    expect(app.body).toBe('保存できない間に書いた文。')
    expect(app.saveStatus).toBe('error')
    expect(app.errorMessage).toContain('残っています')

    vi.restoreAllMocks()
    await app.openEpisode(first)
    await app.openEpisode(second)
    expect(app.body).toBe('保存できない間に書いた文。')
  })

  it('undoing a delete brings back what was on screen, not the last save', async () => {
    const app = await openWithNovel('一話')
    await app.createEpisode()
    const id = app.currentEpisodeId!
    type(app, '消す直前の文。')
    await app.removeEpisode(id)
    await app.undoDelete()
    expect(app.currentEpisodeId).toBe(id)
    expect(app.body).toBe('消す直前の文。')

    type(app, '小説ごと消す直前の文。')
    await app.removeNovel(app.currentNovelId!)
    await app.undoDelete()
    expect(app.episodes).toHaveLength(2)
    await app.openEpisode(id)
    expect(app.body).toBe('小説ごと消す直前の文。')
  })

  it('keeps the undo copy when undoing fails', async () => {
    const app = await openWithNovel('一話')
    await app.createEpisode()
    type(app, '二話')
    await app.removeEpisode(app.currentEpisodeId!)
    storageIsFull()
    await app.undoDelete()
    expect(app.toast).not.toBeNull()

    vi.restoreAllMocks()
    await app.undoDelete()
    expect(app.body).toBe('二話')
  })

  it('picks up what another window saved instead of overwriting it', async () => {
    const a = await openWithNovel('はじめ。')
    const b = await open()
    type(b, 'はじめ。ほかの窓で書いた文。')
    await b.saveNow()
    await a.reloadIfStale()
    expect(a.body).toBe('はじめ。ほかの窓で書いた文。')

    type(a, `${a.body}書きかけ`)
    type(b, '後から保存された文')
    await b.saveNow()
    await a.reloadIfStale()
    expect(a.body).toBe('はじめ。ほかの窓で書いた文。書きかけ')
  })

  it('links a 話 again when it was deleted in another window but written in here', async () => {
    const a = await openWithNovel('はじめ。')
    const b = await open()
    await b.removeNovel(b.currentNovelId!)
    await a.reloadIfStale()
    type(a, 'まだ書いている文。')
    await a.saveNow()
    expect((await open()).body).toBe('まだ書いている文。')
  })
})

describe('AppState — novels and 話', () => {
  beforeEach(() => localStorage.clear())

  it('keeps the title of a single-話 novel in step, until the novel gets its own', async () => {
    const app = await openWithNovel()
    for (const title of ['第', '第一話', '第一話　雨の駅']) {
      app.title = title
      app.markEdited()
      await app.saveNow()
      expect(app.novelTitle).toBe(title)
    }
    await app.updateNovelMeta(app.currentNovelId!, '雨の日だけの駅長', '', '', '')
    app.title = '第一話'
    app.markEdited()
    await app.saveNow()
    expect(app.novelTitle).toBe('雨の日だけの駅長')
  })

  it('starts a new novel when adding a 話 from the built-in guide', async () => {
    const app = await open()
    await app.openNovel(SAMPLE_NOVEL_ID)
    await app.createEpisode()
    expect(app.currentNovelId).not.toBe(SAMPLE_NOVEL_ID)
    expect(app.userNovels).toHaveLength(1)
  })

  it('reopens the guide only when it holds the writer’s only text', async () => {
    expect((await open()).currentNovelId).toBeNull()
    const app = await open()
    await app.openNovel(SAMPLE_NOVEL_ID)
    type(app, 'ここに書いてしまった文。')
    await app.saveNow()
    expect((await open()).body).toBe('ここに書いてしまった文。')
    await app.createNovel()
    expect((await open()).currentNovelId).toBe(app.currentNovelId)
  })

  it('leaves nothing open when the last 話 of a novel is deleted', async () => {
    const app = await openWithNovel('一話だけ')
    await app.removeEpisode(app.currentEpisodeId!)
    expect(app.hasEpisode).toBe(false)
    expect(app.userNovels).toHaveLength(1)
    await app.createEpisode()
    expect(app.hasEpisode).toBe(true)
  })
})
