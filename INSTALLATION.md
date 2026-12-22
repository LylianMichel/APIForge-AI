# Installation locale Windows

PowerShell 5.1 commands (use `npm.cmd` to avoid local execution-policy issues):

```powershell
docker compose up -d
npm.cmd install
npm.cmd run local:setup
npm.cmd run db:migrate
npm.cmd run build
npm.cmd --prefix dashboard run build
npm.cmd run dev
```

In a second terminal run `npm.cmd --prefix dashboard run dev`. Both servers bind to loopback. Node 22 is the supported runtime; this session tested with Node 22.18.0, not the requested 22.24.0. PostgreSQL/Redis readiness: `npm.cmd run db:test`. Backend health: `http://127.0.0.1:3001/health`. Existing database/Redis volumes must remain mounted.

If the API port is occupied, investigate the owning process before changing it. Dashboard proxy accepts `APIFORGE_BACKEND_URL` for an explicitly chosen local backend port.
