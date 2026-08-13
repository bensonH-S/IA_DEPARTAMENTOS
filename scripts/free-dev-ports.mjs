import { execSync } from 'node:child_process'

const ports = process.argv.slice(2).map(Number).filter(Boolean)
if (!ports.length) ports.push(5173)

function pidsOnPort(port) {
  try {
    const out = execSync(`netstat -ano -p tcp`, { encoding: 'utf8' })
    const pids = new Set()
    for (const line of out.split(/\r?\n/)) {
      if (!line.includes(`:${port} `) && !line.includes(`:${port}\t`)) continue
      if (!/LISTENING/i.test(line)) continue
      const pid = line.trim().split(/\s+/).pop()
      if (pid && pid !== '0') pids.add(pid)
    }
    return [...pids]
  } catch {
    return []
  }
}

for (const port of ports) {
  for (const pid of pidsOnPort(port)) {
    try {
      execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' })
      console.log(`Porta ${port}: processo ${pid} encerrado`)
    } catch {
      /* já saiu */
    }
  }
}
