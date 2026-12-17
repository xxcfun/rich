import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { hasService, loadArchives } from './data/service'
import App from './App.vue'
import Home from './views/Home.vue'
import './style.scss'
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: hasService ? '/dashboard' : '/home' },
    { path: '/dashboard', component: () => import('./views/Dashboard.vue') },
    { path: '/home', component: Home },
    { path: '/history', component: () => import('./views/History.vue') },
    { path: '/analysis', component: () => import('./views/Analysis.vue') },
    { path: '/trend', component: () => import('./views/Trend.vue') },
    { path: '/predictions', component: () => import('./views/Predictions.vue') },
    { path: '/pick', component: () => import('./views/Pick.vue') },
    { path: '/studio', component: () => import('./views/Studio.vue') },
    { path: '/lab/validation', component: () => import('./views/Validation.vue') },
    { path: '/lab/evaluation', component: () => import('./views/Evaluation.vue') },
    { path: '/lab/backtest', component: () => import('./views/Backtest.vue') },
    { path: '/lab', component: () => import('./views/Lab.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/home' },
  ],
  scrollBehavior(_to, _from, saved) {
    return saved ?? { top: 0 }
  },
})
void loadArchives().then(() => createApp(App).use(createPinia()).use(router).mount('#app'))
