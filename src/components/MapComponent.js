import { useState, useRef, useEffect } from "react";
import Image from "next/image";
// import MarkerClusterGroup from "react-leaflet-markercluster";
import {
  MapContainer,
  TileLayer,
  LayersControl,
  ImageOverlay,
  Marker,
  Popup,
  useMapEvents,
  ScaleControl,
  Polyline,
  ZoomControl,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
// Default Leaflet marker fix (since React-Leaflet doesn't auto-load icons)
import iconUrl from "leaflet/dist/images/marker-icon.png";
import iconShadow from "leaflet/dist/images/marker-shadow.png";
import RotatedMarker from "./RotatedMarker";
// import "~react-leaflet-markercluster/dist/styles.min.css";
// import Script from "next/script";
import { Icon } from "leaflet"; // Importing L from Leaflet
import ChinaWall from "./ChinaWall";
import BlakelyRock from "./BlakelyRock";
import DecaturReef from "./DecaturReef";
import TheBoss from "./TheBoss";
import LikersReef from "./LikersReef";
import MetridiumWall from "./MetridiumWall";
import NorandersReef from "./NorandersReef";
import VerticalBarge from "./VerticalBarge";
import DeepBarge from "./DeepBarge";
import FourMileRockBarges from "./FourMileRockBarges";
import AlkiReef from "./AlkiReef";
import BlakeIsland from "./BlakeIsland";

const { BaseLayer } = LayersControl;

const MIN_MOVING_SPEED_MPS = 0.5; // ~1.1 mph
const MIN_STEP_DISTANCE_METERS = 3; // Ignore tiny GPS jitter when stationary

// Handles map invalidation on both native fullscreen and iOS pseudo-fullscreen
const MapFullscreenHandler = ({ isPseudoFullscreen }) => {
  const map = useMap();

  useEffect(() => {
    const handleFullscreenChange = () => {
      map.invalidateSize();
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      clearTimeout(timer);
    };
  }, [map, isPseudoFullscreen]);

  return null;
};

const RecenterButton = ({ position }) => {
  const map = useMap();
  const recenter = () => {
    if (position) {
      map.setView(position, map.getZoom());
    }
  };

  return (
    <button
      onClick={recenter}
      className="absolute bottom-[190px] right-2.5 z-[1000] p-2 bg-white rounded-full shadow-lg border-[1px] border-gray-300 hover:bg-gray-100 transition-colors"
      disabled={!position}
      title="Recenter Map"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        strokeWidth="1.5"
        stroke="currentColor"
        className="w-6 h-6"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M19.5 10.5c0 3.86-1.73 7.54-5 9.87-1.35 1-3.26 1-4.62 0-3.27-2.33-5-6.01-5-9.87a7.5 7.5 0 0 1 15 0Z"
        />
      </svg>
    </button>
  );
};

// Component to center the map on the first fix
const RecenterOnFirstFix = ({ position, recenterOnFirstFix }) => {
  const map = useMap();
  useEffect(() => {
    if (position && recenterOnFirstFix.current) {
      map.setView(position, map.getZoom());
      recenterOnFirstFix.current = false; // Reset the flag after recentering
    }
  }, [position, recenterOnFirstFix, map]);
  return null;
};

// Component to center the map on location only when the button is active
const FollowLocation = ({ position, tracking, isFollowing }) => {
  const map = useMap();
  useEffect(() => {
    if (tracking && isFollowing && position) {
      map.panTo(position);
    }
  }, [position, tracking, isFollowing, map]);
  return null;
};

const MapComponent = () => {
  const [coordinates, setCoordinates] = useState({ lat: 0, lng: 0 });
  const componentRef = useRef(null); // Create a ref for the component
  const mapContainerRef = useRef(null); // Ref for the map container for fullscreen
  const [heading, setHeading] = useState(0);
  const [tracking, setTracking] = useState(false);
  const [position, setPosition] = useState(null);
  const watchIdRef = useRef(null);
  const [accuracy, setAccuracy] = useState(null);
  const [speed, setSpeed] = useState(null);
  const [trackHistory, setTrackHistory] = useState([]);
  const [initialCenter] = useState([47.69532618372522, -122.39365052155932]);
  const [initialZoom] = useState(10);
  const recenterOnFirstFix = useRef(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [polylineDistance, setPolylineDistance] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);

  // Function to calculate distance between two coordinates using Haversine formula
  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // metres
    const φ1 = (lat1 * Math.PI) / 180; // φ, λ in radians
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    const d = R * c; // in metres
    return d;
  };

  // Forward azimuth / bearing (0-360 deg) from point 1 to point 2
  const calculateBearing = (lat1, lon1, lat2, lon2) => {
    const toRad = deg => (deg * Math.PI) / 180;
    const toDeg = rad => (rad * 180) / Math.PI;

    const φ1 = toRad(lat1);
    const φ2 = toRad(lat2);
    const Δλ = toRad(lon2 - lon1);

    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);

    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  };

  // Calculate total polyline distance whenever trackHistory changes
  useEffect(() => {
    let totalDistance = 0;
    if (trackHistory.length > 1) {
      for (let i = 0; i < trackHistory.length - 1; i++) {
        const [lat1, lng1] = trackHistory[i];
        const [lat2, lng2] = trackHistory[i + 1];
        totalDistance += calculateDistance(lat1, lng1, lat2, lng2);
      }
    }
    // Convert meters to miles (1 meter = 0.000621371 miles)
    setPolylineDistance(totalDistance * 0.000621371);
  }, [trackHistory]);

  // Listen for native fullscreen changes and sync with pseudo-fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement) || isPseudoFullscreen);
    };

    handleFullscreenChange();
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [isPseudoFullscreen]);

  // Prevent background page scrolling while in pseudo-fullscreen on iOS
  useEffect(() => {
    if (!isPseudoFullscreen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isPseudoFullscreen]);

  // Bathymetry images
  const loadPNGImages = () => {
    const pngImages = [
      {
        name: "Blakely Rock",
        url: "/images/tiles/blakely-rock.png",
        bounds: [
          [47.59222, -122.48403], // Top-left corner
          [47.59809, -122.47479], // Bottom-right corner
        ],
        opacity: 0.9, // Opacity value (0 to 1)
      },
      {
        name: "Alki Reef",
        url: "/images/tiles/alki-rock-reef.png",
        bounds: [
          [47.55537, -122.41015],
          [47.55827, -122.40546],
        ],
        opacity: 0.8,
      },
      {
        name: "4-Mile Rock Barges",
        url: "/images/tiles/4mile-rock-barges.png",
        bounds: [
          [47.63892, -122.42866], // Top-left corner
          [47.64147, -122.42537],
        ],
        opacity: 0.85,
      },
      {
        name: "Shilshole Wrecks",
        url: "/images/tiles/shilshole-wrecks.png",
        bounds: [
          [47.67186, -122.42414], // Top-left corner
          [47.67464, -122.42029],
        ],
        opacity: 0.9,
      },
      {
        name: "Blake Island",
        url: "/images/tiles/blake-island.png",
        bounds: [
          [47.52449, -122.51224], // Top-left corner
          [47.55161, -122.4749],
        ],
        opacity: 0.8,
      },
      {
        name: "Unknown",
        url: "/images/tiles/unknown.png",
        bounds: [
          [47.55717, -122.53996], // Top-left corner
          [47.56418, -122.52653],
        ],
        opacity: 0.8,
      },
      {
        name: "Rockaway",
        url: "/images/tiles/rockaway.png",
        bounds: [
          [47.59485, -122.50344], // Top-left corner
          [47.60307, -122.49202],
        ],
        opacity: 0.8,
      },
      {
        name: "The Boss",
        url: "/images/tiles/the-boss.png",
        bounds: [
          [47.59011, -122.49692], // Top-left corner
          [47.59208, -122.49465],
        ],
        opacity: 0.8,
      },
      {
        name: "Decatur Reef",
        url: "/images/tiles/decatur-reef.png",
        bounds: [
          [47.57815, -122.48856], // Top-left corner
          [47.58509, -122.46771],
        ],
        opacity: 0.8,
      },
      {
        name: "Tyee Shoal",
        url: "/images/tiles/tyee-shoal.png",
        bounds: [
          [47.61056, -122.48673], // Top-left corner
          [47.6182, -122.47214],
        ],
        opacity: 0.8,
      },
      {
        name: "Unknown Wreck",
        url: "/images/tiles/unknown-wreck.png",
        bounds: [
          [47.5028, -122.39527], // Top-left corner
          [47.508, -122.38961],
        ],
        opacity: 0.8,
      },
      {
        name: "Sekiu",
        url: "/images/tiles/sekiu.png",
        bounds: [
          [48.25439, -124.30327], // Top-left corner
          [48.2853, -124.24267],
        ],
        opacity: 0.8,
      },
      {
        name: "Hoko",
        url: "/images/tiles/hoko1.png",
        bounds: [
          [48.26792, -124.35416], // Top-left corner
          [48.29231, -124.30095],
        ],
        opacity: 0.8,
      },
      {
        name: "Bullman",
        url: "/images/tiles/bullman.png",
        bounds: [
          [48.34537, -124.5664], // Top-left corner
          [48.37947, -124.5161],
        ],
        opacity: 0.8,
      },
      {
        name: "Neah",
        url: "/images/tiles/neah.png",
        bounds: [
          [48.36877, -124.62317], // Top-left corner
          [48.395, -124.56549],
        ],
        opacity: 0.8,
      },
      {
        name: "Kydaka",
        url: "/images/tiles/kydaka.png",
        bounds: [
          [48.2844848450342354, -124.4134099999999989], // Top-left corner
          [48.3061851549657462, -124.3533199999999965],
        ],
        opacity: 0.8,
      },
      {
        name: "Day Island",
        url: "/images/tiles/day-island.png",
        bounds: [
          [47.23833, -122.57213], // Top-left corner
          [47.25467, -122.55162],
        ],
        opacity: 0.8,
      },
      {
        name: "Elliot Bay Pier",
        url: "/images/tiles/Elliot-bay-pier.png",
        bounds: [
          [47.625, -122.37592], // Top-left corner
          [47.62628, -122.37266],
        ],
        opacity: 0.8,
      },
    ];
    return pngImages.map((image, index) => (
      <ImageOverlay key={index} url={image.url} bounds={image.bounds} opacity={image.opacity} />
    ));
  };

  // Dive site pins
  const markers = [
    { name: "China Wall", position: [47.5941, -122.4823] },
    { name: "Blakely Rock - Shangri-La", position: [47.5947, -122.477] },
    { name: "The Boss", position: [47.5912, -122.496] },
    { name: "Decatur Reef", position: [47.582, -122.4755] },
    { name: "Noranders Reef", position: [47.5997, -122.4965] },
    { name: "Metridium Wall", position: [47.5974, -122.4961] },
    { name: "Likers Reef", position: [47.5969, -122.4961] },
    { name: "Blakely Harbor", position: [47.5961, -122.4969] },
    { name: "Tyee Shoal", position: [47.6135, -122.479] },
    { name: "4 Mile Rock Barges", position: [47.6403, -122.4267] },
    { name: "Vertical Barge", position: [47.673, -122.4219] },
    { name: "Deep Barge", position: [47.674, -122.423] },
    { name: "Alki Reef", position: [47.557, -122.408] },
    { name: "Blake Island Reef", position: [47.5295, -122.494] },
    { name: "Waterman Wall", position: [47.585167, -122.570667] },
    { name: "The General", position: [47.505297, -122.392454] },
    { name: "Elliot Bay Pier", position: [47.626, -122.374] },
    { name: "Possession Point Ferry", position: [47.897, -122.3932] },
    { name: "YMS359", position: [47.66289027, -122.24050778] },
    { name: "PBM Mariner", position: [47.50560736, -122.21399939] },
    { name: "PV2 Harpoon", position: [47.69425, -122.25866667] },
    { name: "PB4Y", position: [47.67621733, -122.24121458] },
    { name: "Wolf Bay Wreck", position: [47.66498528, -122.25984639] },
    { name: "Wheeler", position: [47.5260778, -122.24347482] },
    { name: "Don Armeni Boat Launch", position: [47.5928, -122.38203] },
    { name: "Atlantic City Boat Launch", position: [47.5227802048354, -122.26314582769103] },
    { name: "Magnuson Park Boat Launch", position: [47.67693572493897, -122.25001765191007] },
    {
      name: "Newport Shores Boat Launch",
      position: [47.575024355970186, -122.18883747206701],
    },
    {
      name: "Eddie Vine Boat Launch",
      position: [47.68691938752875, -122.40328909825571],
    },
    { name: "520 Burned Hull #2", position: [47.64435, -122.27058333] },
    { name: "Atlantic City Scow", position: [47.5253072, -122.25207042] },
    { name: "Arrowhead Point Barge", position: [47.7373314, -122.26950711] },
    { name: "Avenger", position: [47.67497544, -122.22336867] },
    { name: "Boot", position: [47.52270041, -122.25423467] },
    { name: "Cannery Tender", position: [47.64946306, -122.26731114] },
    { name: "Coal Cars", position: [47.6327, -122.257] },
    { name: "Corsair", position: [47.63433615, -122.27302943] },
    { name: "Dawn", position: [47.52233648, -122.25302539] },
    { name: "Diamond Girl", position: [47.52342604, -122.25704704] },
    { name: "Dowell", position: [47.63022743, -122.27068874] },
    { name: "Elfin", position: [47.66104818, -122.2247931] },
    { name: "Falcon", position: [47.67213997, -122.2341587] },
    { name: "Foss 75", position: [47.69392716, -122.24671061] },
    { name: "Fresno", position: [47.60788889, -122.23966667] },
    { name: "Hauled Barge", position: [47.52552985, -122.25124066] },
    { name: "Hauler", position: [47.52636667, -122.25163333] },
    { name: "Healy's, YMS416", position: [47.6658454, -122.23886194] },
    { name: "Landing Craft", position: [47.51247719, -122.21107051] },
    { name: "Lt Hass, Acme", position: [47.60579179, -122.27509632] },
    { name: "PA-d3 Barge", position: [47.52397019, -122.24986201] },
    { name: "Sailboat - 20'", position: [47.54675867, -122.24264574] },
    { name: "Scattered Barge", position: [47.52208122, -122.25557039] },
    { name: "Scout", position: [47.65795, -122.21801667] },
    { name: "Snickerdoodle", position: [47.52253345, -122.26030243] },
    { name: "Sonny", position: [47.52273449, -122.24876758] },
    { name: "Tilted Barge", position: [47.65651222, -122.25236028] },
    { name: "Valiant", position: [47.70596547, -122.25218452] },
    { name: "Vixen", position: [47.60868282, -122.24307474] },
    { name: "Wave, Zippy", position: [47.68179206, -122.23591624] },
    { name: "Wildcat", position: [47.61281385, -122.25561133] },
    { name: "Wooden Scow #2", position: [47.64522686, -122.27349751] },
    { name: "YMS-118;124;311", position: [47.66785715, -122.24131321] },
  ];

  const customIcon = new Icon({ iconUrl: "/images/diving.png", iconSize: [20, 20] });

  // Second custom icon for boat launches
  const customIcon2 = new Icon({ iconUrl: "/images/boat-launch.svg", iconSize: [37, 50] });

  // Nav Icon
  const arrowIcon = new Icon({
    iconUrl: "/images/arrow-icon.png", // path in public folder
    iconSize: [40, 40], // adjust size to your image
    iconAnchor: [20, 20], // center the boat on location
    popupAnchor: [0, -20], // popup appears above the boat
  });

  // State to manage which component to render under the map
  const [selectedComponent, setSelectedComponent] = useState(null);

  // Function to handle click on link in popup
  const handlePopupLinkClick = componentName => {
    setSelectedComponent(componentName);
    componentRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const MapEvents = () => {
    useMapEvents({
      mousemove: e => {
        setCoordinates({ lat: e.latlng.lat, lng: e.latlng.lng });
      },
    });

    return null;
  };

  const DefaultIcon = L.icon({
    iconUrl,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
  });
  L.Marker.prototype.options.icon = DefaultIcon;

  // Function to track and follow user location
  useEffect(() => {
    if (tracking) {
      if (navigator.geolocation) {
        const id = navigator.geolocation.watchPosition(
          pos => {
            const { latitude, longitude, heading, accuracy, speed } = pos.coords;
            const newPosition = [latitude, longitude];
            const hasNativeHeading = typeof heading === "number" && !Number.isNaN(heading);
            const isMovingBySpeed =
              typeof speed === "number" && !Number.isNaN(speed) && speed > MIN_MOVING_SPEED_MPS;

            setPosition(newPosition);
            setAccuracy(accuracy);
            setSpeed(speed);

            setTrackHistory(prevHistory => {
              const updatedHistory = [...prevHistory, newPosition];
              const prevPoint = prevHistory[prevHistory.length - 1];

              if (hasNativeHeading && (isMovingBySpeed || speed === null)) {
                setHeading(heading);
              } else if (prevPoint) {
                const movedMeters = calculateDistance(
                  prevPoint[0],
                  prevPoint[1],
                  latitude,
                  longitude,
                );
                if (movedMeters >= MIN_STEP_DISTANCE_METERS) {
                  setHeading(calculateBearing(prevPoint[0], prevPoint[1], latitude, longitude));
                } else if (!isMovingBySpeed && speed !== null) {
                  setHeading(0);
                }
              } else {
                setHeading(0);
              }

              return updatedHistory;
            });
          },
          err => {
            console.error(err);
            setTracking(false);
          },
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
        );
        watchIdRef.current = id;
      } else {
        alert("Geolocation not supported by your browser.");
        setTracking(false);
      }
    } else {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
        setPosition(null);
        setTrackHistory([]);
        setHeading(0);
        setIsFollowing(false);
      }
    }

    return () => {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [tracking]);

  const toggleTracking = () => {
    setTracking(prevTracking => {
      recenterOnFirstFix.current = !prevTracking;
      return !prevTracking;
    });
  };

  const toggleFollowing = () => {
    setIsFollowing(prev => !prev);
  };

  // Toggles native fullscreen when available, falling back to CSS pseudo-fullscreen on iOS
  const toggleFullscreen = async () => {
    const container = mapContainerRef.current;

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore if not in native fullscreen
      }
      setIsPseudoFullscreen(false);
      return;
    }

    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      return;
    }

    if (container && typeof container.requestFullscreen === "function") {
      try {
        await container.requestFullscreen();
        return;
      } catch {
        // iOS WebKit rejects requestFullscreen() on non-video elements -> fall back
      }
    }

    setIsPseudoFullscreen(true);
  };

  const clearPolyline = () => {
    setTrackHistory([]);
    setPolylineDistance(0);
  };

  function convertToDMS(decimal, isLatitude) {
    const absolute = Math.abs(decimal);
    const degrees = Math.floor(absolute);
    const minutesNotTruncated = (absolute - degrees) * 60;
    const minutes = Math.floor(minutesNotTruncated);
    const seconds = ((minutesNotTruncated - minutes) * 60).toFixed(2);

    let direction = "";
    if (isLatitude) {
      direction = decimal >= 0 ? "N" : "S";
    } else {
      direction = decimal >= 0 ? "E" : "W";
    }

    return `${degrees}° ${minutes}' ${seconds}" ${direction}`;
  }

  const convertToDMSPopup = (coordinate, isLatitude = true) => {
    const absolute = Math.abs(coordinate);
    const degrees = Math.floor(absolute);
    const minutesNotTruncated = (absolute - degrees) * 60;
    const minutes = Math.floor(minutesNotTruncated);
    const seconds = ((minutesNotTruncated - minutes) * 60).toFixed(2);

    let direction = "";
    if (isLatitude) {
      direction = coordinate >= 0 ? "N" : "S";
    } else {
      direction = coordinate >= 0 ? "E" : "W";
    }

    return `${degrees}° ${minutes}' ${seconds}" ${direction}`;
  };

  return (
    <div className="mb-2 flex flex-col mt-4">
      <div className="flex max-w-[1000px] justify-center items-center m-auto flex-col text-center">
        <h1 className="text-3xl">Dive Map</h1>
        <p>Explore the dive sites.</p>
        <Image
          className="h-auto w-[125px] md:w-[200px] p-1"
          src="/images/gpologo-invert.png"
          alt="Devilfish Logo"
          width={600}
          height={272}
        />
      </div>
      <div className="flex pb-3 max-w-[1000px] justify-center align-middle m-auto">
        <p className="m-4 bg-white shadow-lg rounded-md p-4 border-[1px] bg-opacity-60">
          Zoom in and click on a dive flag for more information, and use the layers button to switch
          background maps. The Nautical Chart reveals depths, while the bathymetry overlay unveils
          the underwater topography. Dive site visits depend on weather, tides, and currents. They
          are subject to change by the captain at any moment.
        </p>
      </div>
      <div className="flex justify-center flex-col z-1">
        <div
          ref={mapContainerRef}
          className={
            isPseudoFullscreen
              ? "fixed inset-0 z-[9999] w-screen h-[100dvh] bg-white"
              : "h-[600px] w-full md:h-[500px] shadow-md mb-2 relative"
          }
        >
          <MapContainer
            className="h-full w-full"
            center={initialCenter}
            zoom={initialZoom}
            zoomControl={false}
          >
            <LayersControl position="topright">
              <ScaleControl position="bottomleft" imperial={true} />
              <MapEvents />
              <MapFullscreenHandler isPseudoFullscreen={isPseudoFullscreen} />
              <ZoomControl position="bottomright" />
              {loadPNGImages()}
              {markers.map((marker, index) => (
                <Marker
                  key={index}
                  position={marker.position}
                  icon={
                    marker.name === "Don Armeni Boat Launch" ||
                    marker.name === "Newport Shores Boat Launch" ||
                    marker.name === "Magnuson Park Boat Launch" ||
                    marker.name === "Atlantic City Boat Launch" ||
                    marker.name === "Eddie Vine Boat Launch"
                      ? customIcon2
                      : customIcon
                  }
                >
                  <Popup>
                    <button
                      className="text-blue-700 hover:text-blue-900"
                      onClick={() => handlePopupLinkClick(marker.name)}
                    >
                      {marker.name}
                    </button>
                  </Popup>
                </Marker>
              ))}
              {position && (
                <RotatedMarker
                  position={position}
                  icon={arrowIcon}
                  rotationAngle={heading || 0}
                  rotationOrigin="center"
                />
              )}
              {trackHistory.length > 0 && (
                <Polyline pathOptions={{ color: "#FFD700", weight: 4 }} positions={trackHistory} />
              )}
              <BaseLayer name="Esri World Imagery">
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                  attribution=""
                  maxZoom={21}
                />
              </BaseLayer>
              <BaseLayer checked name="Open Street">
                <TileLayer
                  attribution=""
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxZoom={20}
                />
              </BaseLayer>
              <LayersControl.Overlay checked name="NOAA Bag Relief Model">
                <TileLayer
                  url="https://tiles.arcgis.com/tiles/C8EMgrsFcRFL6LrL/arcgis/rest/services/bag_hillshades/MapServer/tile/{z}/{y}/{x}"
                  attribution='&copy; <a href="https://www.ncei.noaa.gov/maps/bathymetry/" target="_blank">NOAA/NCEI</a>'
                  maxNativeZoom={14}
                  maxZoom={21}
                  opacity={0.9}
                />
              </LayersControl.Overlay>
            </LayersControl>

            {/* FOLLOW BUTTON */}
            <button
              onClick={toggleFollowing}
              className={`absolute bottom-[240px] right-2.5 z-[1000] p-2 rounded-full shadow-lg border-[1px] border-gray-300 transition-colors ${
                isFollowing
                  ? "bg-sky-700 text-white hover:bg-sky-700 active:bg-sky-700"
                  : "bg-white text-gray-700 active:bg-white md:hover:bg-gray-100"
              }`}
              disabled={!position || !tracking}
              title="Toggle Follow Me"
            >
              <svg
                className="w-6 h-6"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15M4.5 12h15" />
              </svg>
            </button>

            <RecenterButton position={position} />
            <RecenterOnFirstFix position={position} recenterOnFirstFix={recenterOnFirstFix} />
            <FollowLocation position={position} tracking={tracking} isFollowing={isFollowing} />
          </MapContainer>

          {/* Clear Polyline Button */}
          <button
            onClick={clearPolyline}
            className="absolute bottom-[50px] left-2.5 z-[1000] p-2 bg-white rounded-full shadow-lg border-[1px] border-gray-300 hover:bg-gray-100 transition-colors"
            title="Clear Polyline"
          >
            <svg
              className="w-6 h-6 text-gray-700"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19 7l-.867 12.142A2 2 0 0116.035 21H7.965a2 2 0 01-1.997-1.858L5 7m5 4v6m4-6v6m1-9V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
          </button>

          {/* Full-screen Button */}
          <button
            onClick={toggleFullscreen}
            className="absolute bottom-[140px] right-2.5 z-[1000] p-2 bg-white rounded-full shadow-lg border border-gray-300 hover:bg-gray-100 transition-colors"
            title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
          >
            {isFullscreen ? (
              <svg
                className="w-6 h-6 text-gray-700"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M5.47 5.47a.75.75 0 011.06 0L12 10.94l5.47-5.47a.75.75 0 111.06 1.06L13.06 12l5.47 5.47a.75.75 0 11-1.06 1.06L12 13.06l-5.47 5.47a.75.75 0 01-1.06-1.06L10.94 12 5.47 6.53a.75.75 0 010-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            ) : (
              <svg
                className="w-6 h-6 text-gray-700"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15.75M20.25 3.75v4.5m0-4.5h-4.5m4.5 0L15 9m5.25 11.25v-4.5m0 4.5h-4.5m4.5 0L15 15.75"
                />
              </svg>
            )}
          </button>

          {/* Tracking Toggle Button */}
          <button
            onClick={toggleTracking}
            className={`absolute -bottom-1 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[1000] text-white bg-opacity-90 p-3 rounded-md shadow-lg text-sm ${
              tracking ? "bg-red-700 hover:bg-red-600" : "bg-sky-700 hover:bg-sky-600"
            }`}
          >
            {tracking ? "Stop Tracking" : "Start Tracking"}
          </button>

          {/* Floating Position Info Box */}
          {tracking && position && (
            <div className="absolute top-[10px] left-2.5 z-[1000] bg-white bg-opacity-90 p-3 rounded-md shadow-lg text-sm">
              <p className="font-bold text-lg">Position Info</p>
              <hr className="my-1" />
              <p>{convertToDMSPopup(position[0], true)}</p>
              <p>{convertToDMSPopup(position[1], false)}</p>

              <p>
                Distance: <span className="font-bold">{polylineDistance.toFixed(2)} mi</span>
              </p>
              {accuracy !== null && (
                <p>
                  <span className="font-bold text-xl">&plusmn;</span>
                  <span className="font-bold text-xl">{(accuracy * 3.28084).toFixed(1)}ft</span>
                </p>
              )}

              {heading !== null && (
                <p>
                  <span className="font-bold text-xl">{heading.toFixed(0)}°</span>
                </p>
              )}
              {speed !== null && (
                <>
                  <p>
                    <span className="font-bold text-2xl">{(speed * 2.237).toFixed(1)}mph</span>
                  </p>
                  <p>
                    <span className="font-bold text-3xl">{(speed * 1.943844).toFixed(1)}knts</span>
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="">
          <div className="flex justify-center items-center gap-4 mt-1 mb-4 ml-2 mr-2">
            {/* Lat/Long Display Div in DMS Format */}
            <div className="text-sm flex flex-col border-[1px] bg-white bg-opacity-60 shadow-md rounded-md p-3">
              <p>{convertToDMS(coordinates.lat, true)}</p>
              <p>{convertToDMS(coordinates.lng, false)}</p>
            </div>
          </div>

          <div ref={componentRef}>
            {selectedComponent === "Blakely Rock - Shangri-La" && <BlakelyRock />}
            {selectedComponent === "China Wall" && <ChinaWall />}
            {selectedComponent === "Decatur Reef" && <DecaturReef />}
            {selectedComponent === "The Boss" && <TheBoss />}
            {selectedComponent === "Likers Reef" && <LikersReef />}
            {selectedComponent === "Metridium Wall" && <MetridiumWall />}
            {selectedComponent === "Noranders Reef" && <NorandersReef />}
            {selectedComponent === "Vertical Barge" && <VerticalBarge />}
            {selectedComponent === "Deep Barge" && <DeepBarge />}
            {selectedComponent === "4 Mile Rock Barges" && <FourMileRockBarges />}
            {selectedComponent === "Alki Reef" && <AlkiReef />}
            {selectedComponent === "Blake Island Reef" && <BlakeIsland />}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MapComponent;
