import { defineConfig } from '@playwright/test'
import {tmpdir} from 'node:os'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'

export default defineConfig({
  testDir:'./tests',
  testMatch:'*.spec.ts',
  workers:1,
  use:{baseURL:'http://127.0.0.1:8781',channel:'msedge',viewport:{width:1440,height:900}},
  webServer:{
    command:'.v3venv\\Scripts\\python.exe tests\\mock_server.py',
    url:'http://127.0.0.1:8781/api/state',
    reuseExistingServer:false,
    env:{STUB_DATA_DIR:mkdtempSync(join(tmpdir(),'cinema-stub-test-'))},
  },
})
