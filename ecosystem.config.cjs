module.exports = {
  apps: [
    {
      name: 'primordia-supervisor',
      script: './supervisor.cjs',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '250M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000
      }
    }
  ]
};
