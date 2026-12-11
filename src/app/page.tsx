
"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { estimateFdkAndBlackPoint } from "@/ai/flows/estimate-fdk-percentage"; // Updated import name to match the combined flow
import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge";
import { Save, Upload, Camera, AlertTriangle, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

// Define types for sample data, including Black Point
interface Sample {
  id: number;
  adjustedFdkPercentage: number;
  fdkPercentage: number;
  fdkKernels: number;
  adjustedBlackPointPercentage: number; // Changed
  blackPointPercentage: number;         // Changed
  blackPointKernels: number;            // Changed
  healthyKernels: number;
  totalKernels: number;
  date: string;
}

const MAX_SAMPLES = 1000; // Define the maximum number of samples to store

export default function Home() {
  const [isCameraActive, setIsCameraActive] = useState(false);
  // Original estimated values from AI
  const [fdkPercentage, setFdkPercentage] = useState<number | null>(null);
  const [fdkKernels, setFdkKernels] = useState<number | null>(null);
  const [blackPointPercentage, setBlackPointPercentage] = useState<number | null>(null); // Changed state name
  const [blackPointKernels, setBlackPointKernels] = useState<number | null>(null);       // Changed state name
  const [healthyKernels, setHealthyKernels] = useState<number | null>(null);
  const [totalKernels, setTotalKernels] = useState<number | null>(null); // Total *identified wheat* kernels

  // Numeric state for correction factors
  const [fdkCorrectionFactor, setFdkCorrectionFactor] = useState<number | null>(1); // Allow null temporarily
  const [blackPointCorrectionFactor, setBlackPointCorrectionFactor] = useState<number | null>(1); // Allow null temporarily // Changed state name
  // String state for correction factor inputs (for direct control and intermediate typing)
  const [fdkFactorInput, setFdkFactorInput] = useState<string>("1.000"); // Start formatted
  const [blackPointFactorInput, setBlackPointFactorInput] = useState<string>("1.000"); // Start formatted // Changed state name

  // Numeric state for adjusted percentages
  const [adjustedFdkPercentage, setAdjustedFdkPercentage] = useState<number | null>(null);
  const [adjustedBlackPointPercentage, setAdjustedBlackPointPercentage] = useState<number | null>(null); // Changed state name

  // String state for adjusted percentage input fields (for direct control and intermediate typing)
  const [adjFdkInputString, setAdjFdkInputString] = useState<string>('');
  const [adjBlackPointInputString, setAdjBlackPointInputString] = useState<string>(''); // Changed state name


  const [samples, setSamples] = useState<Sample[]>([]);
  const [, setCameraStream] = useState<MediaStream | null>(null);
  const cameraRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [processing, setProcessing] = useState(false);
  const [hasCameraPermission, setHasCameraPermission] = useState(false);
  const [nextSampleId, setNextSampleId] = useState(1);
  const [isMounted, setIsMounted] = useState(false); // For hydration fix
  const [showClearConfirm, setShowClearConfirm] = useState(false); // State for clear confirmation dialog

  const { toast } = useToast();

  // --- Local Storage Logic ---
  useEffect(() => {
    // Only run on the client after mount
    setIsMounted(true);
    const storedSamples = localStorage.getItem("grainSamples");
    const storedNextId = localStorage.getItem("nextSampleId");
    if (storedSamples) {
      try {
        const parsedSamples: Sample[] = JSON.parse(storedSamples);
        if (Array.isArray(parsedSamples)) {
          // Ensure older samples have the new Black Point fields
          const migratedSamples = parsedSamples.map(sample => ({
              ...sample,
              // Provide default values if fields are missing
              adjustedBlackPointPercentage: sample.adjustedBlackPointPercentage ?? 0,
              blackPointPercentage: sample.blackPointPercentage ?? 0,
              blackPointKernels: sample.blackPointKernels ?? 0,
          }));
          setSamples(migratedSamples);
        }
      } catch (error) {
        console.error("Error parsing samples from localStorage:", error);
        // localStorage.removeItem("grainSamples"); // Optionally clear corrupted data
      }
    }
    if (storedNextId) {
      const parsedId = parseInt(storedNextId, 10);
      if (!isNaN(parsedId)) {
        setNextSampleId(parsedId);
      }
    }
  }, []); // Empty dependency array ensures this runs only once on mount

  useEffect(() => {
    // Save samples to local storage whenever they change, only on client after mount
    if (isMounted) {
      localStorage.setItem("grainSamples", JSON.stringify(samples));
      localStorage.setItem("nextSampleId", nextSampleId.toString());
    }
  }, [samples, nextSampleId, isMounted]);
  // --- End Local Storage Logic ---

  // --- Camera Logic ---
  useEffect(() => {
    let cancelled = false;

    const getCameraPermission = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setHasCameraPermission(false);
        }
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        } catch (innerError) {
          console.warn("Environment camera not found, trying any video input:", innerError);
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        if (!cancelled) {
          setHasCameraPermission(true);
        }
        // Immediately stop the tracks if we just got them for the check
        stream.getTracks().forEach(track => track.stop());
      } catch (error) {
        console.error('Error accessing camera:', error);
        if (!cancelled) {
          setHasCameraPermission(false);
        }
      }
    };

    getCameraPermission();

    // Cleanup function to stop camera when component unmounts
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setHasCameraPermission(false);
      toast({
        title: "Camera Unavailable",
        description: "Camera access is not supported in this browser or context.",
        variant: "destructive",
      });
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment", // Explicitly use rear camera
            width: { ideal: 1920 }, // Request higher resolution if possible
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (innerError) {
        console.warn("Environment camera failed to start, trying any video input:", innerError);
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      setCameraStream(stream);
      if (cameraRef.current) {
        cameraRef.current.srcObject = stream;
      }
      setIsCameraActive(true);
      setHasCameraPermission(true); // Ensure permission state is true
    } catch (error) {
      console.error("Error accessing camera:", error);
      setHasCameraPermission(false);
      toast({
        title: "Camera Access Failed",
        description: "Could not start camera. Please ensure a camera is connected and permissions are enabled.",
        variant: "destructive",
      });
    }
  };

  const stopCamera = () => {
    // Use a functional update for cameraStream to avoid stale state in cleanup
    setCameraStream(currentStream => {
      if (currentStream) {
        currentStream.getTracks().forEach((track) => track.stop());
      }
      return null; // Set stream state to null
    });
    if (cameraRef.current) {
        cameraRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    // Clear current estimates when camera stops
    setFdkPercentage(null);
    setFdkKernels(null);
    setBlackPointPercentage(null); // Changed
    setBlackPointKernels(null);    // Changed
    setHealthyKernels(null);
    setTotalKernels(null);
    setAdjustedFdkPercentage(null);
    setAdjustedBlackPointPercentage(null); // Changed
    setAdjFdkInputString(''); // Clear input string state
    setAdjBlackPointInputString(''); // Clear input string state // Changed
    // Reset correction factors when camera stops
    setFdkCorrectionFactor(1);
    setBlackPointCorrectionFactor(1); // Changed
    setFdkFactorInput("1.000"); // Reset formatted
    setBlackPointFactorInput("1.000"); // Reset formatted // Changed
  };
  // --- End Camera Logic ---


  // --- Image Processing and AI ---
  const captureFrame = async () => {
    if (!cameraRef.current || !isCameraActive) {
      toast({
        title: "Error",
        description: "Camera not active or not initialized.",
        variant: "destructive",
      });
      return;
    }
    setProcessing(true);
    const video = cameraRef.current;
    const canvas = canvasRef.current;

    if (!canvas) {
      toast({
        title: "Error",
        description: "Canvas not initialized.",
        variant: "destructive",
      });
      setProcessing(false);
      return;
    }

    const videoWidth = video.videoWidth;
    const videoHeight = video.videoHeight;

    if (videoWidth === 0 || videoHeight === 0) {
      toast({
          title: "Error",
          description: "Video dimensions not available yet. Please wait.",
          variant: "destructive",
      });
      setProcessing(false);
      return;
    }

    // Make canvas square using the smaller dimension
    const size = Math.min(videoWidth, videoHeight);
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Calculate cropping parameters to center the square capture
      const x = (videoWidth - size) / 2;
      const y = (videoHeight - size) / 2;
      ctx.drawImage(video, x, y, size, size, 0, 0, size, size);
    } else {
        toast({
            title: "Error",
            description: "Could not get canvas context.",
            variant: "destructive",
        });
        setProcessing(false);
        return;
    }

    const dataUrl = canvas.toDataURL("image/jpeg");

    try {
      // Use the updated flow name
      const result = await estimateFdkAndBlackPoint({ photoDataUri: dataUrl });

      // Set original estimated values
      setFdkPercentage(result.fdkPercentage);
      setFdkKernels(result.fdkKernels);
      setBlackPointPercentage(result.blackPointPercentage); // Changed
      setBlackPointKernels(result.blackPointKernels);       // Changed
      setHealthyKernels(result.healthyKernels);
      // Use the totalKernels value returned by the API (identified wheat kernels)
      setTotalKernels(result.totalKernels);

      // Get current numeric factors (use state, not potentially stale input string)
      const currentFdkFactor = fdkCorrectionFactor ?? 1; // Default to 1 if null
      const currentBlackPointFactor = blackPointCorrectionFactor ?? 1; // Default to 1 if null // Changed

      // Calculate and set initial adjusted values based on numeric states
      const initialAdjFdk = result.fdkPercentage * currentFdkFactor;
      const initialAdjBp = result.blackPointPercentage * currentBlackPointFactor; // Changed variable name

      setAdjustedFdkPercentage(initialAdjFdk);
      setAdjustedBlackPointPercentage(initialAdjBp); // Changed state setter

      // Update the string input states as well, formatted to 2 decimal places
      setAdjFdkInputString(initialAdjFdk.toFixed(2));
      setAdjBlackPointInputString(initialAdjBp.toFixed(2)); // Changed state setter

      setProcessing(false);
      toast({
        title: "Success",
        description: "Grain analysis estimated.",
      });
    } catch (error: unknown) {
      console.error("Error estimating grain analysis:", error);
      setProcessing(false);
      const errorMessage = error instanceof Error ? error.message : "An unknown error occurred.";
      toast({
        title: "Error estimating grain analysis",
        description: errorMessage,
        variant: "destructive",
      });
       // Clear estimates on error
       setFdkPercentage(null);
       setFdkKernels(null);
       setBlackPointPercentage(null);  // Changed
       setBlackPointKernels(null);     // Changed
       setHealthyKernels(null);
       setTotalKernels(null);
       setAdjustedFdkPercentage(null);
       setAdjustedBlackPointPercentage(null); // Changed
       setAdjFdkInputString('');
       setAdjBlackPointInputString('');      // Changed
    }
  };
  // --- End Image Processing and AI ---

   // --- Functions to Update Factors Based on Adjusted Values ---
   const updateFdkFactor = useCallback((adjustedValue: number | null) => {
       if (adjustedValue !== null && !isNaN(adjustedValue) && fdkPercentage !== null && fdkPercentage > 0) {
           const newFactor = adjustedValue / fdkPercentage;
           const roundedFactor = parseFloat(newFactor.toFixed(3));
           setFdkCorrectionFactor(roundedFactor); // Update numeric state
           setFdkFactorInput(roundedFactor.toFixed(3)); // Update string state formatted
       } else if (adjustedValue === 0 && fdkPercentage === 0) {
           setFdkCorrectionFactor(1);
           setFdkFactorInput("1.000");
       } else if (adjustedValue !== null && !isNaN(adjustedValue) && adjustedValue >= 0 && fdkPercentage === 0) {
           setFdkCorrectionFactor(1); // Cannot determine factor if original is 0 but adjusted is > 0
           setFdkFactorInput("1.000");
       } else if (adjustedValue === null || isNaN(adjustedValue)) {
           // When adjusted value is cleared or invalid, reset factor to 1
           setFdkCorrectionFactor(1);
           setFdkFactorInput("1.000");
       }
   }, [fdkPercentage]);

   // Updated function for Black Point
   const updateBlackPointFactor = useCallback((adjustedValue: number | null) => {
       if (adjustedValue !== null && !isNaN(adjustedValue) && blackPointPercentage !== null && blackPointPercentage > 0) {
           const newFactor = adjustedValue / blackPointPercentage;
           const roundedFactor = parseFloat(newFactor.toFixed(3));
           setBlackPointCorrectionFactor(roundedFactor); // Update numeric state
           setBlackPointFactorInput(roundedFactor.toFixed(3)); // Update string state formatted
       } else if (adjustedValue === 0 && blackPointPercentage === 0) {
           setBlackPointCorrectionFactor(1);
           setBlackPointFactorInput("1.000");
       } else if (adjustedValue !== null && !isNaN(adjustedValue) && adjustedValue >= 0 && blackPointPercentage === 0) {
           setBlackPointCorrectionFactor(1); // Cannot determine factor if original is 0 but adjusted is > 0
           setBlackPointFactorInput("1.000");
       } else if (adjustedValue === null || isNaN(adjustedValue)) {
           // When adjusted value is cleared or invalid, reset factor to 1
           setBlackPointCorrectionFactor(1);
           setBlackPointFactorInput("1.000");
       }
   }, [blackPointPercentage]);


  // --- Correction Factor and Adjusted Percentage Synchronization ---

  // Effect to recalculate adjusted percentages when FACTOR (numeric state) or ORIGINAL % changes
  useEffect(() => {
    if (fdkPercentage !== null && fdkCorrectionFactor !== null) {
      const newAdjValue = fdkPercentage * fdkCorrectionFactor;
      setAdjustedFdkPercentage(newAdjValue);
      setAdjFdkInputString(newAdjValue.toFixed(2)); // Sync string state
    } else if (fdkPercentage === null) { // Only clear if original is null
        // If original % is null, clear adjusted values
        setAdjustedFdkPercentage(null);
        setAdjFdkInputString('');
    }
  }, [fdkPercentage, fdkCorrectionFactor]); // Depends on original % and numeric factor


  // Updated Effect for Black Point (Factor -> Adjusted %)
  useEffect(() => {
    if (blackPointPercentage !== null && blackPointCorrectionFactor !== null) { // Changed
      const newAdjValue = blackPointPercentage * blackPointCorrectionFactor; // Changed
      setAdjustedBlackPointPercentage(newAdjValue); // Changed state setter
      setAdjBlackPointInputString(newAdjValue.toFixed(2)); // Changed state setter & sync string
    } else if (blackPointPercentage === null) { // Only clear if original is null // Changed
       setAdjustedBlackPointPercentage(null); // Changed state setter
       setAdjBlackPointInputString(''); // Changed
    }
  }, [blackPointPercentage, blackPointCorrectionFactor]); // Depends on original % and numeric factor // Changed


  // Effect to recalculate FACTOR when ADJUSTED % (numeric state) changes
  // This effect runs AFTER the input handler updates the numeric state
  useEffect(() => {
      updateFdkFactor(adjustedFdkPercentage);
  }, [adjustedFdkPercentage, updateFdkFactor]); // Depend only on numeric state and updater

  // Updated Effect for Black Point (Adjusted % -> Factor)
  useEffect(() => {
     updateBlackPointFactor(adjustedBlackPointPercentage); // Changed
  }, [adjustedBlackPointPercentage, updateBlackPointFactor]); // Depend only on numeric state and updater // Changed


  // --- Handlers for Input Changes ---

 const handleAdjustedFdkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputString = e.target.value;
    // Allow only numbers, one decimal point, and potentially a leading minus (though we prevent negative saving)
    const sanitizedString = inputString.replace(/[^\d.-]/g, '').replace(/(\..*)\./g, '$1').replace(/(?!^)-/g, '');

    setAdjFdkInputString(sanitizedString); // Update the string state directly with sanitized value

    // Handle empty string for clearing
    if (sanitizedString === '' || sanitizedString === '-') {
        setAdjustedFdkPercentage(null); // Treat as null numeric value
        return;
    }

    const newAdjustedValue = parseFloat(sanitizedString);

    // Update numeric state only if it's a valid non-negative number
    if (!isNaN(newAdjustedValue) && newAdjustedValue >= 0) {
        setAdjustedFdkPercentage(newAdjustedValue);
    } else {
        // If input is invalid (but not empty/just '-'), set numeric state to null
         setAdjustedFdkPercentage(null);
        // Optionally show toast for clearly invalid non-numeric characters AFTER sanitization
        if (isNaN(newAdjustedValue) && sanitizedString !== '' && sanitizedString !== '-') {
             toast({
                 title: "Invalid Input",
                 description: "Please enter a valid positive number for Adjusted FDK %.",
                 variant: "destructive",
                 duration: 2000,
             });
         }
    }
 };


  // Updated handler for Black Point Adjusted %
  const handleAdjustedBlackPointChange = (e: React.ChangeEvent<HTMLInputElement>) => {
     const inputString = e.target.value;
     // Allow only numbers, one decimal point, and potentially a leading minus
     const sanitizedString = inputString.replace(/[^\d.-]/g, '').replace(/(\..*)\./g, '$1').replace(/(?!^)-/g, '');
     setAdjBlackPointInputString(sanitizedString); // Update string state // Changed

     if (sanitizedString === '' || sanitizedString === '-') {
         setAdjustedBlackPointPercentage(null); // Changed
         return;
     }

     const newAdjustedValue = parseFloat(sanitizedString);

     if (!isNaN(newAdjustedValue) && newAdjustedValue >= 0) {
         setAdjustedBlackPointPercentage(newAdjustedValue); // Update numeric state // Changed
     } else {
         setAdjustedBlackPointPercentage(null); // Changed
         if (isNaN(newAdjustedValue) && sanitizedString !== '' && sanitizedString !== '-') { // Changed toast message
             toast({
                 title: "Invalid Input",
                 description: "Please enter a valid positive number for Adj. Black Point %.", // Changed
                 variant: "destructive",
                 duration: 2000,
             });
         }
     }
 };

  // Blur handler for Adjusted FDK % to format the input string
  const handleAdjustedFdkBlur = () => {
      const numericValue = adjustedFdkPercentage;
      if (numericValue !== null && !isNaN(numericValue) && numericValue >= 0) {
          setAdjFdkInputString(numericValue.toFixed(2)); // Format the string state
      } else { // If null, NaN, or negative, clear the input string
          setAdjFdkInputString('');
          setAdjustedFdkPercentage(null); // Ensure numeric state is null too
      }
  };


  // Blur handler for Adjusted Black Point %
  const handleAdjustedBlackPointBlur = () => {
      const numericValue = adjustedBlackPointPercentage; // Changed
      if (numericValue !== null && !isNaN(numericValue) && numericValue >= 0) {
          setAdjBlackPointInputString(numericValue.toFixed(2)); // Format string state // Changed
      } else { // Clear if invalid
          setAdjBlackPointInputString(''); // Changed
          setAdjustedBlackPointPercentage(null); // Ensure numeric state is null too // Changed
      }
  };



 const handleFdkCorrectionFactorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
     const value = e.target.value;
      // Allow only numbers and one decimal point
     const sanitizedValue = value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
     setFdkFactorInput(sanitizedValue); // Update string state with sanitized value

     // Allow empty string or just a decimal point temporarily
     if (sanitizedValue === '' || sanitizedValue === '.') {
         setFdkCorrectionFactor(null); // Treat as potentially invalid until blur
         return;
     }

     const newFactor = parseFloat(sanitizedValue);

     if (!isNaN(newFactor) && newFactor >= 0) {
         setFdkCorrectionFactor(newFactor); // Update numeric factor state
     } else {
          setFdkCorrectionFactor(null); // Set numeric state to null if invalid
         // Handle clearly invalid non-numeric input after sanitization
         if (isNaN(newFactor) && sanitizedValue !== '' && sanitizedValue !== '.') {
             toast({
                 title: "Invalid Input",
                 description: "Please enter a valid positive number for Correction Factor FDK.",
                 variant: "destructive",
                 duration: 2000,
             });
         }
     }
 };


  // Blur handler for FDK Correction Factor to format input string and handle empty/invalid
  const handleFdkCorrectionFactorBlur = () => {
    const currentString = fdkFactorInput;
    const numericValue = parseFloat(currentString);

    // If empty, invalid, or negative on blur, reset to 1
    if (currentString === '' || isNaN(numericValue) || numericValue < 0 || currentString === '.') {
        setFdkCorrectionFactor(1);
        setFdkFactorInput('1.000');
    } else {
        // Valid number, format it to 3 decimal places
        const roundedFactor = parseFloat(numericValue.toFixed(3));
        setFdkCorrectionFactor(roundedFactor); // Ensure numeric state matches rounded value
        setFdkFactorInput(roundedFactor.toFixed(3)); // Format the string state
    }
  };


  // Updated handler for Black Point Correction Factor Change
  const handleBlackPointCorrectionFactorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
     const value = e.target.value;
      // Allow only numbers and one decimal point
     const sanitizedValue = value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
     setBlackPointFactorInput(sanitizedValue); // Update string state // Changed

      // Allow empty string or just a decimal point temporarily
      if (sanitizedValue === '' || sanitizedValue === '.') {
          setBlackPointCorrectionFactor(null); // Treat as potentially invalid until blur
          return;
      }


     const newFactor = parseFloat(sanitizedValue);

     if (!isNaN(newFactor) && newFactor >= 0) {
        setBlackPointCorrectionFactor(newFactor); // Update numeric state // Changed
     } else {
          setBlackPointCorrectionFactor(null); // Changed // Set numeric state to null if invalid
         // Handle clearly invalid non-numeric input after sanitization
         if (isNaN(newFactor) && sanitizedValue !== '' && sanitizedValue !== '.') { // Changed toast message
             toast({
                 title: "Invalid Input",
                 description: "Please enter a valid positive number for Correction Factor Black Point.", // Changed
                 variant: "destructive",
                 duration: 2000,
             });
         }
     }
  };

   // Updated handler for Black Point Correction Factor Blur
  const handleBlackPointCorrectionFactorBlur = () => {
    const currentString = blackPointFactorInput; // Changed
    const numericValue = parseFloat(currentString);

    // If empty, invalid, or negative on blur, reset to 1
    if (currentString === '' || isNaN(numericValue) || numericValue < 0 || currentString === '.') { // Changed
        setBlackPointCorrectionFactor(1); // Changed
        setBlackPointFactorInput('1.000'); // Changed
    } else {
        // Valid number, format it to 3 decimal places
        const roundedFactor = parseFloat(numericValue.toFixed(3));
        setBlackPointCorrectionFactor(roundedFactor); // Ensure numeric state matches rounded value // Changed
        setBlackPointFactorInput(roundedFactor.toFixed(3)); // Format the string state // Changed
    }
  };


  // --- End Correction Factor and Adjusted Percentage Handling ---


  // --- Sample Management ---
  const saveSample = () => {
     // Use the numeric state values for saving
     const finalAdjustedFdk = adjustedFdkPercentage;
     const finalAdjustedBlackPoint = adjustedBlackPointPercentage; // Changed

     // Check if all required values are valid non-negative numbers before saving
     if (
         fdkPercentage === null || isNaN(fdkPercentage) || fdkPercentage < 0 ||
         fdkKernels === null || isNaN(fdkKernels) || fdkKernels < 0 ||
         blackPointPercentage === null || isNaN(blackPointPercentage) || blackPointPercentage < 0 || // Changed
         blackPointKernels === null || isNaN(blackPointKernels) || blackPointKernels < 0 ||       // Changed
         healthyKernels === null || isNaN(healthyKernels) || healthyKernels < 0 ||
         totalKernels === null || isNaN(totalKernels) || totalKernels < 0 ||
         finalAdjustedFdk === null || isNaN(finalAdjustedFdk) || finalAdjustedFdk < 0 || // Check numeric state
         finalAdjustedBlackPoint === null || isNaN(finalAdjustedBlackPoint) || finalAdjustedBlackPoint < 0 // Check numeric state // Changed
       ) {
       toast({
         title: "Error Saving Sample",
         description: "Incomplete or invalid estimation data (values must be non-negative). Cannot save.",
         variant: "destructive",
       });
       return;
     }


     if (samples.length >= MAX_SAMPLES) {
       toast({
         title: "Storage Limit Reached",
         description: `Cannot save more than ${MAX_SAMPLES} samples. Please export and clear existing data.`,
         variant: "destructive",
       });
       return;
     }
      // Updated Sample structure
     const newSample: Sample = {
       id: nextSampleId,
       adjustedFdkPercentage: finalAdjustedFdk, // Use final numeric value
       fdkPercentage: fdkPercentage,
       fdkKernels: fdkKernels,
       adjustedBlackPointPercentage: finalAdjustedBlackPoint, // Changed // Use final numeric value
       blackPointPercentage: blackPointPercentage,           // Changed
       blackPointKernels: blackPointKernels,                 // Changed
       healthyKernels: healthyKernels,
       totalKernels: totalKernels,
       date: new Date().toLocaleDateString('en-US'), // Consistent date format
     };


    setSamples((prevSamples) => [newSample, ...prevSamples]); // Add to the beginning
    setNextSampleId(prevId => prevId + 1);

    toast({
      title: "Success",
      description: `Sample ${newSample.id} saved.`,
    });
  };

  const exportSamples = () => {
    if (samples.length === 0) {
      toast({
        title: "Error",
        description: "No samples to export.",
        variant: "destructive",
      });
      return;
    }
     // Updated CSV Header
    const csvHeader = [
        "ID",
        "Adjusted FDK Percentage",
        "FDK Percentage",
        "FDK Kernels",
        "Adjusted Black Point Percentage", // Changed
        "Black Point Percentage",         // Changed
        "Black Point Kernels",            // Changed
        "Healthy Kernels",
        "Total Kernels",
        "Date"
    ].join(",");

    // Use the full samples array for export
     // Updated CSV Rows mapping
    const csvRows = samples.map((s) =>
        [
            s.id,
            s.adjustedFdkPercentage.toFixed(2),
            s.fdkPercentage.toFixed(2),
            s.fdkKernels,
            (s.adjustedBlackPointPercentage ?? 0).toFixed(2), // Add nullish coalescing for safety
            (s.blackPointPercentage ?? 0).toFixed(2),         // Add nullish coalescing for safety
            s.blackPointKernels ?? 0,                         // Add nullish coalescing for safety
            s.healthyKernels,
            s.totalKernels,
            s.date
        ].join(",")
    );

    const csvContent = "data:text/csv;charset=utf-8," + [csvHeader, ...csvRows].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "grain_analysis_samples.csv");
    document.body.appendChild(link); // Required for Firefox
    link.click();
    document.body.removeChild(link); // Clean up

    toast({
      title: "Success",
      description: `${samples.length} samples exported.`,
    });
  };

  // Function to clear all samples
  const clearHistory = () => {
    setSamples([]);
    setNextSampleId(1); // Reset sample ID counter
    localStorage.removeItem("grainSamples"); // Clear from localStorage
    localStorage.removeItem("nextSampleId");
    toast({
      title: "History Cleared",
      description: "All saved samples have been removed.",
    });
    setShowClearConfirm(false); // Close the dialog after clearing
  };
  // --- End Sample Management ---

  // Conditional return for hydration mismatch prevention
  if (!isMounted) {
    // Render nothing or a basic loading indicator on the server or before hydration
    return null;
  }

  // Determine if Save button should be enabled
  const canSaveSample =
    fdkPercentage !== null &&
    !isNaN(fdkPercentage) && fdkPercentage >= 0 &&
    fdkKernels !== null &&
    !isNaN(fdkKernels) && fdkKernels >= 0 &&
    blackPointPercentage !== null &&          // Changed
    !isNaN(blackPointPercentage) && blackPointPercentage >= 0 && // Changed
    blackPointKernels !== null &&             // Changed
    !isNaN(blackPointKernels) && blackPointKernels >= 0 && // Changed
    healthyKernels !== null &&
    !isNaN(healthyKernels) && healthyKernels >= 0 &&
    totalKernels !== null &&
    !isNaN(totalKernels) && totalKernels >= 0 &&
    adjustedFdkPercentage !== null && // Use the numeric state for checks
    !isNaN(adjustedFdkPercentage) && adjustedFdkPercentage >= 0 &&
    adjustedBlackPointPercentage !== null && // Use the numeric state for checks // Changed
    !isNaN(adjustedBlackPointPercentage) && adjustedBlackPointPercentage >= 0 && // Changed
    !processing;


  // Determine if Export button should be enabled
  const canExportSamples = samples.length > 0 && !processing;


  return (
    <div className="flex flex-col items-center justify-start min-h-dvh bg-background p-2 sm:p-4">
      <div className="w-full max-w-lg flex flex-col space-y-4">
        <Card className="w-full bg-card shadow-lg rounded-xl overflow-hidden">
          <CardHeader className="p-4">
            <CardTitle className="text-xl font-bold text-center">GrainAI</CardTitle> {/* App Name Changed */}
            <CardDescription className="text-center text-sm">
              Estimate FDK and Black Point in wheat samples. {/* Changed Description */}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center space-y-2 p-4"> {/* Reduced space-y */}
            {/* Camera Feed Area */}
            <div className="relative w-full aspect-square rounded-lg overflow-hidden border bg-muted">
              <video
                ref={cameraRef}
                className="w-full h-full object-cover"
                autoPlay
                playsInline // Important for iOS
                muted
                suppressHydrationWarning // Added to potentially help with hydration issues
              />
              {/* Hidden canvas for frame capture */}
              <canvas
                  ref={canvasRef}
                  className="hidden"
                  width="0"
                  height="0"
              ></canvas>
              {!hasCameraPermission && !isCameraActive && ( // Show only if no permission AND camera is not trying to be active
                <div className="absolute inset-0 bg-black/70 flex items-center justify-center p-4">
                  <Alert variant="destructive">
                    <AlertTriangle className="h-5 w-5" />
                    <AlertTitle>Camera Access Required</AlertTitle>
                    <AlertDescription>
                      Allow camera access in browser settings.
                    </AlertDescription>
                  </Alert>
                </div>
              )}
              {processing && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                  <Badge variant="secondary" className="text-lg p-3">Processing...</Badge>
                </div>
              )}
            </div>

             {/* Estimation Results Area */}
            {(fdkPercentage !== null || blackPointPercentage !== null || totalKernels !== null || adjustedFdkPercentage !== null || adjustedBlackPointPercentage !== null ) ? ( // Check if any valid numeric data exists
              <Card className="w-full p-3 bg-secondary rounded-md mt-2"> {/* Added mt-2 for spacing */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                     {/* Adjusted FDK */}
                    <Label htmlFor="adjFdkInput" className="font-semibold text-right">Adj. FDK %:</Label>
                    <Input
                      id="adjFdkInput"
                      type="text" // Changed to text for better mobile backspace
                      inputMode="decimal" // Hint for mobile keyboard
                      pattern="[0-9]*[.]?[0-9]*" // Allow numbers and one decimal
                      value={adjFdkInputString} // Controlled by string state
                      onChange={handleAdjustedFdkChange}
                      onBlur={handleAdjustedFdkBlur} // Format on blur
                      className="h-7 text-sm font-bold text-primary p-1 border-primary/50 focus:ring-primary" // Style for editable field
                      disabled={processing || fdkPercentage === null} // Disable if no original estimate
                      aria-label="Adjusted FDK Percentage Input"
                     />
                     {/* Original FDK */}
                    <Label className="text-muted-foreground text-right">FDK %:</Label>
                    <div>{fdkPercentage !== null ? fdkPercentage.toFixed(2) : 'N/A'}</div>
                    <Label className="text-muted-foreground text-right">FDK Kernels:</Label>
                    <div>{fdkKernels !== null ? fdkKernels : 'N/A'}</div>

                    {/* Adjusted Black Point */}
                    <Label htmlFor="adjBpInput" className="font-semibold text-right">Adj. Black Point %:</Label> {/* Changed Label */}
                    <Input
                        id="adjBpInput" // Changed ID
                        type="text" // Changed to text for better mobile backspace
                        inputMode="decimal"
                        pattern="[0-9]*[.]?[0-9]*" // Allow numbers and one decimal
                        value={adjBlackPointInputString} // Controlled by string state // Changed
                        onChange={handleAdjustedBlackPointChange} // Changed Handler
                        onBlur={handleAdjustedBlackPointBlur} // Format on blur // Changed Handler
                        className="h-7 text-sm font-bold text-primary p-1 border-primary/50 focus:ring-primary"
                        disabled={processing || blackPointPercentage === null} // Disable if no original estimate // Changed
                        aria-label="Adjusted Black Point Percentage Input" // Changed Aria Label
                     />
                    {/* Original Black Point */}
                    <Label className="text-muted-foreground text-right">Black Point %:</Label> {/* Changed Label */}
                    <div>{blackPointPercentage !== null ? blackPointPercentage.toFixed(2) : 'N/A'}</div> {/* Changed */}
                    <Label className="text-muted-foreground text-right">Black Point Kernels:</Label> {/* Changed Label */}
                    <div>{blackPointKernels !== null ? blackPointKernels : 'N/A'}</div> {/* Changed */}

                    {/* Healthy and Total */}
                    <Label className="text-muted-foreground text-right">Healthy Kernels:</Label>
                    <div>{healthyKernels !== null ? healthyKernels : 'N/A'}</div>
                    <Label className="text-muted-foreground text-right">Total Kernels:</Label>
                    <div>{totalKernels !== null ? totalKernels : 'N/A'}</div>
                  </div>
              </Card>
            ) : (
                 // Placeholder or message when no results yet
                 <div className="w-full p-3 text-center text-muted-foreground text-sm mt-2"> {/* Added mt-2 */}
                     {isCameraActive ? 'Capture a frame to see results.' : 'Start the camera and capture a frame.'}
                 </div>
            )}


            {/* Control Buttons */}
            <div className="w-full flex flex-col sm:flex-row justify-center items-center space-y-2 sm:space-y-0 sm:space-x-2 pt-2">
              <Button
                variant={isCameraActive ? "outline" : "default"}
                onClick={isCameraActive ? stopCamera : startCamera}
                disabled={processing}
                className="w-full sm:w-auto flex-grow"
                aria-label={isCameraActive ? "Stop Camera" : "Start Camera"}
              >
                <Camera className="mr-2 h-4 w-4" />
                {isCameraActive ? "Stop Camera" : "Start Camera"}
              </Button>
              <Button
                onClick={captureFrame}
                disabled={!isCameraActive || processing}
                className="w-full sm:w-auto flex-grow"
                aria-label="Capture Frame for Analysis"
              >
                Capture Frame
              </Button>
            </div>

            {/* Correction Factor Inputs */}
            <div className="w-full grid grid-cols-2 gap-x-4 gap-y-2 pt-3">
                <div className="space-y-1">
                    <Label htmlFor="fdkCorrection" className="text-xs font-medium">Correction Factor FDK</Label>
                    <Input
                        id="fdkCorrection"
                        type="number" // Keep type="number" for arrows
                        inputMode="decimal" // Hint for mobile keyboard with decimal
                        step="0.001" // Allow finer adjustment for factors
                        value={fdkFactorInput} // Use controlled string state
                        onChange={handleFdkCorrectionFactorChange}
                        onBlur={handleFdkCorrectionFactorBlur} // Finalize value on blur
                        className="h-9 text-sm"
                        disabled={processing}
                        aria-label="FDK Correction Factor Input"
                        min="0" // Prevent negative numbers via arrows
                    />
                </div>
                 {/* Updated Correction Factor Input for Black Point */}
                 <div className="space-y-1">
                    <Label htmlFor="bpCorrection" className="text-xs font-medium">Correction Factor Black Point</Label> {/* Changed Label */}
                    <Input
                        id="bpCorrection" // Changed ID
                        type="number" // Keep type="number" for arrows
                        inputMode="decimal"
                        step="0.001"
                        value={blackPointFactorInput} // Use controlled string state // Changed
                        onChange={handleBlackPointCorrectionFactorChange} // Changed Handler
                        onBlur={handleBlackPointCorrectionFactorBlur} // Finalize value on blur // Changed Handler
                        className="h-9 text-sm"
                        disabled={processing}
                        aria-label="Black Point Correction Factor Input" // Changed Aria Label
                        min="0" // Prevent negative numbers via arrows
                    />
                </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-between p-4 border-t"> {/* Added border-t */}
            <Button
              variant="silver" // Use the silver variant
              onClick={saveSample}
              disabled={!canSaveSample} // Use dedicated check for saving
              className="flex-grow mr-1 hover:bg-neutral-400 dark:hover:bg-neutral-500" // Added hover effect back explicitly
              aria-label="Save Current Sample"
            >
              <Save className="mr-2 h-4 w-4" />
              Save Sample
            </Button>
            <Button
                variant="default" // Keep default variant for Export
                onClick={exportSamples}
                disabled={!canExportSamples} // Use dedicated check for exporting
                className="flex-grow ml-1"
                aria-label="Export All Saved Samples">
              <Upload className="mr-2 h-4 w-4" />
              Export Samples
            </Button>
          </CardFooter>
        </Card>

        <Card className="w-full bg-card shadow-lg rounded-xl overflow-hidden"> {/* Added overflow-hidden */}
          <CardHeader className="p-4 flex flex-row justify-between items-center"> {/* Flex layout for title and button */}
            <div>
              <CardTitle className="text-lg font-semibold">Sample History (Last 10)</CardTitle>
              <CardDescription>
                A history of your saved estimations ({samples.length} total saved).
              </CardDescription>
            </div>
            {/* Clear History Button with Confirmation Dialog */}
             <AlertDialog open={showClearConfirm} onOpenChange={setShowClearConfirm}>
               <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" disabled={samples.length === 0}>
                    <Trash2 className="mr-1 h-4 w-4" /> Clear
                  </Button>
               </AlertDialogTrigger>
               <AlertDialogContent>
                 <AlertDialogHeader>
                   <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                   <AlertDialogDescription>
                     This action cannot be undone. This will permanently delete all {samples.length} saved sample records.
                   </AlertDialogDescription>
                 </AlertDialogHeader>
                 <AlertDialogFooter>
                   <AlertDialogCancel onClick={() => setShowClearConfirm(false)}>Cancel</AlertDialogCancel>
                   <AlertDialogAction onClick={clearHistory}>
                     Yes, Clear History
                   </AlertDialogAction>
                 </AlertDialogFooter>
               </AlertDialogContent>
             </AlertDialog>
          </CardHeader>
          <CardContent className="p-0"> {/* Remove padding for full-width table */}
            <div className="overflow-x-auto"> {/* Enable horizontal scroll on small screens */}
              <Table>
                <TableHeader>
                  {/* Updated Table Headers */}
                  <TableRow>
                    <TableHead className="w-[50px] px-2 py-2 text-xs whitespace-nowrap">ID</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Adj. FDK Percentage</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">FDK Percentage</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">FDK Kernels</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Adj. Black Point Percentage</TableHead> {/* Changed */}
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Black Point Percentage</TableHead> {/* Changed */}
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Black Point Kernels</TableHead> {/* Changed */}
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Healthy Kernels</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Total Kernels</TableHead>
                    <TableHead className="px-2 py-2 text-xs whitespace-nowrap">Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {samples.slice(0, 10).map((sample) => ( // Display only the first 10 samples
                    // Updated Table Row data mapping
                    <TableRow key={sample.id}>
                      <TableCell className="font-medium px-2 py-1 text-xs">{sample.id}</TableCell>
                      <TableCell className="px-2 py-1 text-xs">{sample.adjustedFdkPercentage.toFixed(2)}</TableCell>
                      <TableCell className="px-2 py-1 text-xs">{sample.fdkPercentage.toFixed(2)}</TableCell>
                      <TableCell className="px-2 py-1 text-xs">{sample.fdkKernels}</TableCell>
                      {/* Use optional chaining and nullish coalescing for safety */}
                      <TableCell className="px-2 py-1 text-xs">{(sample.adjustedBlackPointPercentage ?? 0).toFixed(2)}</TableCell> {/* Changed */}
                      <TableCell className="px-2 py-1 text-xs">{(sample.blackPointPercentage ?? 0).toFixed(2)}</TableCell> {/* Changed */}
                      <TableCell className="px-2 py-1 text-xs">{sample.blackPointKernels ?? 0}</TableCell> {/* Changed */}
                      <TableCell className="px-2 py-1 text-xs">{sample.healthyKernels}</TableCell>
                      <TableCell className="px-2 py-1 text-xs">{sample.totalKernels}</TableCell>
                      <TableCell className="px-2 py-1 text-xs">{sample.date}</TableCell>
                    </TableRow>
                  ))}
                  {samples.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center px-2 py-4 text-sm text-muted-foreground">
                        No samples saved yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
