const baseUrl = (process.env.DSH_BASE_URL || 'http://127.0.0.1:60085').replace(/\/$/, '')
const apiBase = `${baseUrl}/ai-employee-council/v1`

const probes = [
  ['GET', '/state'],
  ['GET', '/decision-map'],
  ['GET', '/employee/experiences'],
  ['POST', '/employee/experiences/expire'],
  ['POST', '/task/final-outcome'],
]

let failed = false
for (const [method, path] of probes) {
  try {
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {},
      ...(method === 'POST' ? { body: '{}' } : {}),
    })
    if (response.status === 404) {
      failed = true
      console.error(`MISSING ${method} ${path} -> 404`)
    } else {
      console.log(`OK ${method} ${path} -> ${response.status}`)
    }
  } catch (error) {
    failed = true
    console.error(`UNREACHABLE ${method} ${path} -> ${error.message}`)
  }
}

if (failed) {
  console.error('检测到 DSH 仍运行旧插件后端或路由未注册。请重载 @local/ai-employee-council 后重试。')
  process.exit(1)
}
