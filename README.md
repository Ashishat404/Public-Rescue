# Public Rescue System

React + FastAPI rescue dashboard with a persistent SQLite database, incident workflow, team assignment, live map markers, and sensor-triggered incident creation. The demo dataset covers all 13 districts of Uttarakhand.

## Backend (FastAPI)
    cd backend
    pip install -r requirements.txt
    uvicorn main:app --reload        # http://127.0.0.1:8000/docs

The database is created automatically as `rescue.db` on first startup. 

The seed data includes two district response teams and one monitoring node for each of Uttarakhand's 13 districts: Almora, Bageshwar, Chamoli, Champawat, Dehradun, Haridwar, Nainital, Pauri Garhwal, Pithoragarh, Rudraprayag, Tehri Garhwal, Udham Singh Nagar, and Uttarkashi. These are reference/demo coordinates for the prototype, not live government feeds or an official SDRF station roster.

Public reporting describes SDRF deployment in statewide, seasonal totals (including 38 teams across vulnerable locations in 13 districts in 2022 and 41 teams statewide for the 2025 monsoon), but does not publish a current fixed team count for each district. The two teams per district in this prototype are a planning assumption, not a claim about actual district allocations. Confirm operational team locations and availability with the Uttarakhand State Disaster Management Authority before relying on them.

Sources: [Times of India: 2022 Uttarakhand deployment report](https://search.brave.com/search?q=%2238+teams+of+State+Disaster+Response+Force%22+Uttarakhand) · [Times of India: 2025 monsoon deployment report](https://search.brave.com/search?q=%22SDRF+deploys+41+teams%22+Uttarakhand) · [Uttarakhand State Disaster Management Authority](https://usdma.uk.gov.in/)

Main endpoints:

- `POST /auth/signup` (administrator only) and `POST /auth/login` 
- `GET /auth/me`
- `GET /incidents` and `POST /incidents`
- `PATCH /incidents/{id}/assign`
- `PATCH /incidents/{id}/status`
- `GET /teams` and `GET /sensors`
- `POST /sensor-data`

Public users can view incidents and submit reports without an account. Staff accounts are used for assignment, status updates, sensor ingestion, and future operational tools. Public staff self-registration is disabled; an authenticated administrator must create additional accounts through the signup API. Staff passwords are hashed with PBKDF2 and login sessions expire after 12 hours.

In development, startup seeds these idempotent demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@publicrescue.local` | `RescueAdmin!2026` |
| Staff operator | `operator@publicrescue.local` | `RescueOperator!2026` |
| QA staff tester | `qa@publicrescue.local` | `RescueQa!2026` |

Set `PUBLIC_RESCUE_ENV=production` to prevent demo-account seeding. Change or remove these credentials before exposing a non-development deployment.

For a production deployment, use HTTPS, add rate limiting, rotate all development credentials, and move the SQLite database to managed storage.

## Frontend (React + Leaflet + OpenStreetMap)
    cd frontend
    npm install
    npm run dev                      # http://localhost:5173 

To view the development site on a phone, connect the phone and computer to the same Wi-Fi network. Vite listens on the local network, so find the computer's IPv4 address with `ipconfig` and open `http://YOUR_IPV4_ADDRESS:5173` on the phone, for example `http://192.168.1.25:5173`. Keep the FastAPI server running with `uvicorn main:app --reload`; the frontend proxies API requests to it automatically. If Windows Firewall prompts for access, allow Python/Node on Private networks.

The Vite development server proxies `/api/*` requests to FastAPI. The frontend uses `/api/incidents`, `/api/teams`, and the related workflow endpoints.

OpenStreetMap provides the base map tiles. For production use, verify authority contacts, hospital/shelter locations, risk boundaries, and sensor readings against official sources such as the Uttarakhand government, the State Disaster Management Authority, IMD, and OpenStreetMap contributors.

## Test the sensor flow (should auto-create an incident)
    curl -X POST http://127.0.0.1:8000/sensor-data -H "Content-Type: application/json" \
      -d '{"sensor_id":"NODE-01","lat":29.7,"lng":80.3,"rainfall_mm":120,"soil_moisture":85}'
