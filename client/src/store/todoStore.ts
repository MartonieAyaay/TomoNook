import { create } from 'zustand'
import {
  CATEGORY_NAME_MAX,
  DEFAULT_CATEGORY_COLOR,
  DEFAULT_PRIORITIES,
  MAX_CATEGORIES,
  MAX_PRIORITIES,
  PRIORITY_NAME_MAX,
  today,
  type DayKey,
  type PriorityStyle,
  type Todo,
  type TodoCategory,
} from '@tomonook/shared'
import { load, save } from '../lib/storage.ts'

interface TodoState {
  categories: TodoCategory[]
  todos: Todo[]
  /** Name and color of each priority level, highest first. */
  priorities: PriorityStyle[]
  /** Whether the user has been through priority setup (shown before their first task). */
  prioritiesSetUp: boolean
  addCategory: (name: string, color: string) => void
  updateCategory: (id: string, patch: Partial<Omit<TodoCategory, 'id'>>) => void
  deleteCategory: (id: string) => void
  /** Without a priority the task gets the lowest level. */
  addTodo: (categoryId: string, day: DayKey, title: string, priority?: string, daily?: boolean) => void
  /** Makes a task permanent (it returns every day) or stops it returning. */
  setTodoDaily: (id: string, daily: boolean) => void
  /** Puts today's copy of every daily task on the list, if it isn't there yet. */
  rollDaily: () => void
  updateTodoTitle: (id: string, title: string) => void
  setTodoPriority: (id: string, priority: string) => void
  /**
   * Replaces the priority levels (highest first) and marks setup as done.
   * Tasks on a level that's gone drop to the lowest one.
   */
  savePriorities: (styles: PriorityStyle[]) => void
  /**
   * Move a task into a category, placed just before `beforeId`
   * (or after everything else when null). Also used for reordering.
   */
  moveTodo: (id: string, categoryId: string, beforeId: string | null) => void
  toggleTodo: (id: string) => void
  deleteTodo: (id: string) => void
}

const DEFAULT_CATEGORIES: TodoCategory[] = [
  { id: 'general', name: 'To-do', color: DEFAULT_CATEGORY_COLOR },
]

const cleanName = (name: string) => name.trim().slice(0, CATEGORY_NAME_MAX)

/** The last (lowest) level, which new tasks get by default. */
export const lowest = (priorities: PriorityStyle[]) => priorities[priorities.length - 1]

/** A task's level, falling back to the lowest. */
export const priorityOf = (priorities: PriorityStyle[], id: string | undefined) =>
  priorities.find((p) => p.id === id) ?? lowest(priorities)

// Categories saved before colors existed get the default color.
const storedCategories = load('categories', DEFAULT_CATEGORIES).map((c) => ({
  ...c,
  color: c.color ?? DEFAULT_CATEGORY_COLOR,
}))

export const useTodoStore = create<TodoState>((set) => ({
  categories: storedCategories,
  todos: load('todos', [] as Todo[]),
  // Levels saved before they could be added/removed used `level` as their id.
  priorities: load('priorities', DEFAULT_PRIORITIES).map((p) => ({
    id: p.id ?? (p as { level?: string }).level ?? crypto.randomUUID(),
    name: p.name,
    color: p.color,
  })),
  prioritiesSetUp: load('prioritiesSetUp', false),

  addCategory: (name, color) =>
    set((s) =>
      s.categories.length >= MAX_CATEGORIES || !cleanName(name)
        ? s
        : { categories: [...s.categories, { id: crypto.randomUUID(), name: cleanName(name), color }] },
    ),

  updateCategory: (id, patch) =>
    set((s) => ({
      categories: s.categories.map((c) =>
        c.id === id
          ? { ...c, ...patch, name: patch.name === undefined ? c.name : cleanName(patch.name) || c.name }
          : c,
      ),
    })),

  deleteCategory: (id) =>
    set((s) => ({
      categories: s.categories.filter((c) => c.id !== id),
      todos: s.todos.filter((t) => t.categoryId !== id),
    })),

  addTodo: (categoryId, day, title, priority, daily) =>
    set((s) => {
      const id = crypto.randomUUID()
      return {
        todos: [
          ...s.todos,
          {
            id,
            categoryId,
            day,
            title,
            priority: priority ?? lowest(s.priorities).id,
            done: false,
            ...(daily ? { daily: true, seriesId: id } : {}),
          },
        ],
      }
    }),

  setTodoDaily: (id, daily) =>
    set((s) => {
      const todo = s.todos.find((t) => t.id === id)
      if (!todo) return s
      const seriesId = todo.seriesId ?? id
      // The whole series switches together, so the newest copy decides what happens tomorrow.
      return {
        todos: s.todos.map((t) =>
          t.id === id || t.seriesId === seriesId ? { ...t, daily, seriesId } : t,
        ),
      }
    }),

  rollDaily: () =>
    set((s) => {
      const day = today()
      const newest = new Map<string, Todo>()
      for (const t of s.todos) {
        const seen = t.seriesId && newest.get(t.seriesId)
        if (t.seriesId && (!seen || t.day > seen.day)) newest.set(t.seriesId, t)
      }
      const fresh = [...newest.values()]
        .filter((t) => t.daily && t.day < day && s.categories.some((c) => c.id === t.categoryId))
        .map(({ completedAt: _completedAt, ...t }): Todo => ({ ...t, id: crypto.randomUUID(), day, done: false }))
      return fresh.length > 0 ? { todos: [...s.todos, ...fresh] } : s
    }),

  setTodoPriority: (id, priority) =>
    set((s) => ({ todos: s.todos.map((t) => (t.id === id ? { ...t, priority } : t)) })),

  savePriorities: (styles) =>
    set((s) => {
      const priorities = styles
        .slice(0, MAX_PRIORITIES)
        .map((p, i) => ({ ...p, name: p.name.trim().slice(0, PRIORITY_NAME_MAX) || `Level ${i + 1}` }))
      if (priorities.length === 0) return s
      const ids = new Set(priorities.map((p) => p.id))
      const fallback = lowest(priorities).id
      return {
        prioritiesSetUp: true,
        priorities,
        todos: s.todos.map((t) => (t.priority && !ids.has(t.priority) ? { ...t, priority: fallback } : t)),
      }
    }),

  updateTodoTitle: (id, title) =>
    set((s) => ({
      todos: s.todos.map((t) => (t.id === id && title.trim() ? { ...t, title: title.trim() } : t)),
    })),

  moveTodo: (id, categoryId, beforeId) =>
    set((s) => {
      const todo = s.todos.find((t) => t.id === id)
      if (!todo || id === beforeId) return s
      const rest = s.todos.filter((t) => t.id !== id)
      const index = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1
      const moved = { ...todo, categoryId }
      if (index === -1) rest.push(moved)
      else rest.splice(index, 0, moved)
      return { todos: rest }
    }),

  toggleTodo: (id) =>
    set((s) => ({
      todos: s.todos.map((t) =>
        t.id === id
          ? { ...t, done: !t.done, completedAt: t.done ? undefined : new Date().toISOString() }
          : t,
      ),
    })),

  deleteTodo: (id) =>
    set((s) => {
      const todo = s.todos.find((t) => t.id === id)
      const rest = s.todos.filter((t) => t.id !== id)
      if (!todo?.daily || !todo.seriesId) return { todos: rest }
      // Deleting the newest copy of a daily task ends it, or it would just come back tomorrow.
      const newest = !rest.some((t) => t.seriesId === todo.seriesId && t.day > todo.day)
      return {
        todos: newest ? rest.map((t) => (t.seriesId === todo.seriesId ? { ...t, daily: false } : t)) : rest,
      }
    }),
}))

// A new day brings back the daily tasks: on open, and if the app is left open past midnight.
useTodoStore.getState().rollDaily()
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) useTodoStore.getState().rollDaily()
})
window.setInterval(() => useTodoStore.getState().rollDaily(), 60_000)

useTodoStore.subscribe((s) => {
  save('categories', s.categories)
  save('todos', s.todos)
  save('priorities', s.priorities)
  save('prioritiesSetUp', s.prioritiesSetUp)
})
