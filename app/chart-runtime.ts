// Register only the controllers and elements used by the operational dashboards.
// This module is imported lazily; no Chart.js runtime is required for first paint.
import {Chart,BarController,BarElement,CategoryScale,LinearScale,LineController,LineElement,PointElement,DoughnutController,ArcElement,Tooltip} from "chart.js";
Chart.register(BarController,BarElement,CategoryScale,LinearScale,LineController,LineElement,PointElement,DoughnutController,ArcElement,Tooltip);
export {Chart};
