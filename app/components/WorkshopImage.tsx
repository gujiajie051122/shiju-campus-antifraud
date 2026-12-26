import Image from 'next/image';

type Props = {
 src:string;
 width:number;
 height:number;
 alt:string;
 className?:string;
 loading?:'lazy'|'eager';
};

// Workshop assets are sized before shipping, or resized locally by the upload
// canvas. Keep their exact URLs (including private data URLs and the lossless
// code) without a dependency on a Workers Images binding or a second encode.
export function WorkshopImage(props:Props){
 return <Image {...props} alt={props.alt} unoptimized/>;
}
