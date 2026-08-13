# IA Departamentos — Levantamento de Requisitos

Portal Grupo Alvim. Em produção a raiz abre direto em **Perguntas**.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Produção (Docker)

```bash
cd /var/www/app/IA_Departament
docker compose up -d --build
docker logs -f ia-departamentos
```

- App: **http://IP_DA_VPS:3009** → abas Perguntas / Respostas / Contatos / WhatsApp / Logs
- Formulário público (WhatsApp): `/formulario/:id`
- Logs no host: `./Logs/app.log` (volume `./Logs:/app/Logs`)

Reutiliza o gateway `vision-check-wpp` na rede `vision-check-net` (sem container WPP novo).
