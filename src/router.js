import { createRouter, createWebHashHistory } from 'vue-router'
import { loadSession, session } from './lib/session.js'
import PublicLanding from './views/PublicLanding.vue'
import AuthView from './views/AuthView.vue'
import PortalView from './views/PortalView.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: PublicLanding, meta: { title: 'MIMAROPA Research, Connected' } },
    { path: '/login', name: 'login', component: AuthView, meta: { title: 'Sign in', publicOnly: true } },
    { path: '/register', name: 'register', component: AuthView, meta: { title: 'Create researcher account', publicOnly: true } },
    { path: '/portal/:section?', name: 'portal', component: PortalView, meta: { title: 'Research portal', requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, from, saved) { return saved || { top: 0 } },
})

router.beforeEach(async to => {
  if (to.meta.requiresAuth) {
    const user = await loadSession()
    if (!user) return { name: 'login', query: { redirect: to.fullPath } }
    const section = to.params.section || 'overview'
    const allowed = user.role === 'admin'
      ? ['overview', 'proposals', 'budgets', 'researchers', 'compliance', 'strategy', 'users', 'activity', 'profile']
      : ['overview', 'proposals', 'profile']
    if (!allowed.includes(section)) return { path: '/portal/overview', replace: true }
  }
  if (to.meta.publicOnly && session.user) return { path: '/portal/overview' }
  return true
})

router.afterEach(to => { document.title = `${to.meta.title || 'Research Portal'} — MinSU CMI` })

export default router
