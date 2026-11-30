import type { SongInfo } from '@/types';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import './library.css';
import {
  emptyLibrary,
  readLibrary,
  storageKey,
  trackId,
  type Library,
  type Playlist,
} from './model';

type Editor =
  | { kind: 'new'; song?: SongInfo }
  | { kind: 'add'; song: SongInfo }
  | { kind: 'rename' | 'delete'; list: Playlist };
interface LibraryApi {
  data: Library;
  update: (change: (previous: Library) => Library) => boolean;
  edit: (editor: Editor) => void;
}
const Context = createContext<LibraryApi>(undefined!);
export const useLibrary = () => useContext(Context);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Library>(() => {
    try {
      return readLibrary();
    } catch {
      return emptyLibrary;
    }
  });
  const [editor, edit] = useState<Editor | null>(null);
  const [notice, notify] = useState('');
  useEffect(() => {
    const sync = () => {
      try {
        setData(readLibrary());
      } catch {
        notify('无法读取本机音乐库');
      }
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === storageKey) sync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => notify(''), 3500);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  function update(change: (previous: Library) => Library) {
    try {
      const next = change(readLibrary());
      localStorage.setItem(storageKey, JSON.stringify(next));
      setData(next);
      return true;
    } catch {
      notify('保存失败，请检查本机存储后重试');
      return false;
    }
  }
  return (
    <Context.Provider value={{ data, update, edit }}>
      {children}
      {editor && (
        <LibraryEditor
          key={editor.kind}
          editor={editor}
          close={() => edit(null)}
        />
      )}
      {notice && (
        <div className="lib-notice" role="alert">
          {notice}
        </div>
      )}
    </Context.Provider>
  );
}

function LibraryEditor({
  editor,
  close,
}: {
  editor: Editor;
  close: () => void;
}) {
  const { data, update, edit } = useLibrary();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(
    editor.kind === 'rename' ? editor.list.name : '',
  );
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const title = {
    new: '新建歌单',
    rename: '重命名歌单',
    delete: '删除歌单',
    add: '加入歌单',
  }[editor.kind];
  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入歌单名称');
      return;
    }
    if (
      data.playlists.some(
        (p) =>
          p.name === trimmed &&
          !(editor.kind === 'rename' && editor.list.id === p.id),
      )
    ) {
      setError('已有同名歌单');
      return;
    }
    if (editor.kind === 'new') {
      const list = {
        id: crypto.randomUUID(),
        name: trimmed,
        tracks: editor.song ? [trackId(editor.song)] : [],
      };
      if (update((d) => ({ ...d, playlists: [...d.playlists, list] }))) close();
    } else if (
      editor.kind === 'rename' &&
      update((d) => ({
        ...d,
        playlists: d.playlists.map((p) =>
          p.id === editor.list.id ? { ...p, name: trimmed } : p,
        ),
      }))
    )
      close();
  }
  return (
    <dialog
      ref={dialog}
      className="lib-dialog"
      aria-labelledby="lib-editor-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <header>
          <h2 id="lib-editor-title">{title}</h2>
          <button aria-label="关闭" onClick={close}>
            ×
          </button>
        </header>
        {editor.kind === 'add' ? (
          <>
            <p>
              {editor.song.name} · {editor.song.artist.replace(/^专辑-/, '')}
            </p>
            {data.playlists.map((p) => {
              const id = trackId(editor.song),
                added = p.tracks.includes(id);
              return (
                <button
                  className="lib-choice"
                  key={p.id}
                  disabled={added}
                  onClick={() => {
                    if (
                      update((d) => ({
                        ...d,
                        playlists: d.playlists.map((list) =>
                          list.id === p.id && !list.tracks.includes(id)
                            ? { ...list, tracks: [...list.tracks, id] }
                            : list,
                        ),
                      }))
                    )
                      close();
                  }}
                >
                  {p.name}
                  <small>{added ? '已加入' : p.tracks.length + ' 首'}</small>
                </button>
              );
            })}
            <button
              className="lib-primary"
              onClick={() => edit({ kind: 'new', song: editor.song })}
            >
              新建歌单并加入
            </button>
          </>
        ) : editor.kind === 'delete' ? (
          <>
            <p>删除歌单《{editor.list.name}》？</p>
            <button className="lib-secondary" onClick={close}>
              取消
            </button>{' '}
            <button
              className="lib-danger"
              onClick={() => {
                if (
                  update((d) => ({
                    ...d,
                    playlists: d.playlists.filter(
                      (p) => p.id !== editor.list.id,
                    ),
                  }))
                )
                  close();
              }}
            >
              删除歌单
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              autoFocus
              aria-label="歌单名称"
              placeholder="歌单名称"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
            />
            {error && <p role="alert">{error}</p>}
            <button className="lib-primary" type="submit">
              {editor.kind === 'new' ? '创建歌单' : '保存'}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}

export function SongActions({ song }: { song: SongInfo }) {
  const { data, update, edit } = useLibrary();
  const id = trackId(song),
    liked = data.liked.includes(id);
  return (
    <span className="lib-actions">
      <button
        type="button"
        title={liked ? '取消喜欢' : '加入我喜欢'}
        aria-label={(liked ? '取消喜欢 ' : '喜欢 ') + song.name}
        aria-pressed={liked}
        onClick={() =>
          update((d) => ({
            ...d,
            liked: d.liked.includes(id)
              ? d.liked.filter((k) => k !== id)
              : [id, ...d.liked],
          }))
        }
      >
        {liked ? '♥' : '♡'}
      </button>
      <button
        type="button"
        title="加入歌单"
        aria-label={'加入歌单 ' + song.name}
        onClick={() => edit({ kind: 'add', song })}
      >
        ＋
      </button>
    </span>
  );
}
