import sys
sys.path.append('Backend/app')
from database import engine, SessionLocal
import models
from datetime import date, timedelta, datetime

def seed_rich_curator_data():
    db = SessionLocal()
    try:
        # 1. Get or create agency
        agency = db.query(models.Agency).first()
        if not agency:
            agency = models.Agency(name="VoyageIQ Concierge Agency")
            db.add(agency)
            db.flush()

        # 2. Get Demo Organizer (agent_id = 2 usually)
        organizer = db.query(models.Agent).filter(models.Agent.email == 'organizer@voyageiq.com').first()
        if not organizer:
            print("Demo organizer not found")
            return
        
        # 3. Get Demo Traveler
        traveler = db.query(models.Agent).filter(models.Agent.email == 'demo@voyageiq.com').first()

        print(f"Seeding data for Organizer: {organizer.name} (id={organizer.id}), Agency id={agency.id}")

        # 4. Clients for organizer
        clients_data = [
            {"name": "Lady Victoria Sterling", "email": "v.sterling@mayfair-estates.co.uk", "phone": "+44 20 7946 0912"},
            {"name": "The Aris Family", "email": "aris.family@luxurytravel.ch", "phone": "+41 22 730 5900"},
            {"name": "Marcus & Sofia", "email": "marcus.lindqvist@oslo-ventures.no", "phone": "+47 21 00 00 00"},
            {"name": "Demo Traveler", "email": "demo@voyageiq.com", "phone": "+1 (555) 019-2834"},
        ]

        client_objs = {}
        for c in clients_data:
            existing = db.query(models.Client).filter(models.Client.email == c["email"]).first()
            if not existing:
                cl = models.Client(
                    agency_id=agency.id,
                    agent_id=organizer.id,
                    name=c["name"],
                    email=c["email"],
                    phone=c["phone"]
                )
                db.add(cl)
                db.flush()
                client_objs[c["name"]] = cl
                print(f"Created client {cl.name} (id={cl.id})")
            else:
                existing.agent_id = organizer.id
                client_objs[c["name"]] = existing
                print(f"Updated client {existing.name} (id={existing.id})")

        db.commit()

        # 5. Trips for organizer
        today = date.today()
        trips_specs = [
            {
                "client": "The Aris Family",
                "destination": "Swiss Alps, Switzerland",
                "status": "confirmed",
                "budget": 6500,
                "start_date": today + timedelta(days=2),
                "end_date": today + timedelta(days=7),
                "itinerary": [
                    {"day": 1, "title": "Arrive in Geneva & Scenic Train to Zermatt", "desc": "Take the scenic panoramic train along Lake Geneva.\nDrop bags at the chalet and check out the Matterhorn view.\nCasual fondue and raclette dinner in town."},
                    {"day": 2, "title": "Gornergrat Railway & Glacier Lake Walk", "desc": "Ride the cogwheel train up to Gornergrat.\nWalk down to Riffelsee lake for glacier reflections.\nWarm tea and pastries on the terrace before heading back down."},
                    {"day": 3, "title": "Mountain Trails & Quiet Afternoon", "desc": "Easy morning walk along the car-free village streets.\nLunch outdoors looking up at the peaks.\nUnwind at the thermal baths in the late afternoon."},
                    {"day": 4, "title": "Glacier Express to St. Moritz", "desc": "Hop on the Glacier Express through high mountain passes.\nLunch onboard while watching the valleys roll by.\nCheck in at St. Moritz and take an evening lakeside stroll."},
                ]
            },
            {
                "client": "Marcus & Sofia",
                "destination": "Lofoten Islands, Norway",
                "status": "in_review",
                "budget": 4800,
                "start_date": today + timedelta(days=14),
                "end_date": today + timedelta(days=19),
                "itinerary": [
                    {"day": 1, "title": "Fly into Svolvær & Waterfront Rorbuer Check-in", "desc": "Private transfer to historic red fisherman cabin on stilts.\nSeafood tasting menu at Børsen Spiseri with local arctic cod."},
                    {"day": 2, "title": "Reinefjorden Cruise & Midnight Sun Experience", "desc": "Private RIB boat safari through dramatic Reinefjorden peaks.\nSeaside Roastery coffee stop & evening outdoor cedarwood sauna."},
                    {"day": 3, "title": "Lofotr Viking Cultural Exploration", "desc": "Guided private tour of the 83-meter Chieftain Longhouse.\nTraditional Viking feast with mead and acoustic folk performance."},
                ]
            },
            {
                "client": "Lady Victoria Sterling",
                "destination": "Amalfi Coast, Italy",
                "status": "proposal_sent",
                "budget": 12500,
                "start_date": today + timedelta(days=30),
                "end_date": today + timedelta(days=35),
                "quote": {"base": 9800, "markup": 2700, "total": 12500},
                "itinerary": [
                    {"day": 1, "title": "Helicopter Transfer to Ravello Clifftop Villa", "desc": "Naples private helicopter arrival with coastal aerial vista.\nChampagne check-in at Villa Cimbrone overlooking the Tyrrhenian Sea."},
                    {"day": 2, "title": "Private Sunset Yacht Charter to Capri & Faraglioni", "desc": "Board 48ft Riva Dolceriva yacht at Amalfi marina.\nCruise through the Blue Grotto and hidden swim coves of Capri.\nSunset aperitivo anchored off Faraglioni rocks."},
                    {"day": 3, "title": "Michelin Dining & Ravello Lemon Grove", "desc": "Exclusive morning tour of heritage organic limoncello groves.\nDinner at Michelin-starred Rossellinis on panoramic terrace."},
                ]
            },
            {
                "client": "Demo Traveler",
                "destination": "Kyoto & Tokyo, Japan",
                "status": "in_review",
                "budget": 8500,
                "start_date": today + timedelta(days=45),
                "end_date": today + timedelta(days=51),
                "itinerary": [
                    {"day": 1, "title": "Tokyo Arrival & Shinkansen Gran Class to Kyoto", "desc": "Bullet train transfer with Mt. Fuji views.\nCheck into traditional luxury Ryokan with private onsen garden."},
                    {"day": 2, "title": "Private Bamboo Grove & Zen Tea Ceremony", "desc": "Early morning access to Arashiyama Bamboo Grove before crowds.\nPrivate tea ceremony hosted by 14th-generation tea master in Daitoku-ji."},
                    {"day": 3, "title": "Fushimi Inari Torii Gates & Gion Kaiseki", "desc": "Sunset hike through the thousands of vermilion torii gates.\n10-course seasonal kaiseki dinner with Maiko cultural conversation."},
                ]
            }
        ]

        for spec in trips_specs:
            cl = client_objs.get(spec["client"])
            if not cl:
                continue

            # Check if matching trip already exists
            existing_trip = db.query(models.Trip).filter(
                models.Trip.destination == spec["destination"],
                models.Trip.client_id == cl.id
            ).first()

            if not existing_trip:
                trip = models.Trip(
                    agent_id=organizer.id,
                    client_id=cl.id,
                    destination=spec["destination"],
                    status=spec["status"],
                    budget=spec["budget"],
                    start_date=spec["start_date"],
                    end_date=spec["end_date"]
                )
                db.add(trip)
                db.flush()
                print(f"Created trip {trip.destination} (id={trip.id}, status={trip.status})")
            else:
                existing_trip.status = spec["status"]
                existing_trip.budget = spec["budget"]
                existing_trip.start_date = spec["start_date"]
                existing_trip.end_date = spec["end_date"]
                existing_trip.agent_id = organizer.id
                trip = existing_trip
                print(f"Updated trip {trip.destination} (id={trip.id})")

            # Add itineraries if empty
            existing_itin = db.query(models.Itinerary).filter(models.Itinerary.trip_id == trip.id).count()
            if existing_itin == 0 and "itinerary" in spec:
                for item in spec["itinerary"]:
                    itin = models.Itinerary(
                        trip_id=trip.id,
                        day_number=item["day"],
                        title=item["title"],
                        description=item["desc"]
                    )
                    db.add(itin)
                print(f"  Added {len(spec['itinerary'])} days of itinerary to trip {trip.id}")

            # Add quote if present
            if "quote" in spec:
                existing_quote = db.query(models.Quote).filter(models.Quote.trip_id == trip.id).first()
                if not existing_quote:
                    q = models.Quote(
                        agency_id=agency.id,
                        agent_id=organizer.id,
                        client_id=cl.id,
                        trip_id=trip.id,
                        base_cost=spec["quote"]["base"],
                        markup_percentage=round((spec["quote"]["markup"] / spec["quote"]["base"]) * 100, 1),
                        total_price=spec["quote"]["total"],
                        status="proposed",
                        currency="USD",
                        details="Concierge VIP Proposal with private yacht charter and helicopter transfer included."
                    )
                    db.add(q)
                    print(f"  Added quote to trip {trip.id}")

        db.commit()
        print("Successfully seeded rich curator data!")
    except Exception as e:
        db.rollback()
        print("Error seeding curator data:", e)
    finally:
        db.close()

if __name__ == '__main__':
    seed_rich_curator_data()
