import Workspace from '../Workspace';
import {ReviewEntry} from '../components/ReviewEntry';
export default function Page(){return <ReviewEntry fallback={<Workspace initialSection="review"/>}/>;}
