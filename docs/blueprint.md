# **App Name**: FDK Scanner

## Core Features:

- Live Camera Feed: Display a live video feed from the phone's camera.
- FDK Percentage Estimation: Utilize a pre-trained TensorFlow.js model tool to analyze the live camera feed and estimate the percentage of Fusarium Damaged Kernels (FDK).
- Data Storage and Export: Store up to 500 sample results locally and export them as a CSV file for compatibility with Excel or other data processing tools.

## Style Guidelines:

- Primary color: A clean white or light gray background to ensure clear visibility of the grain samples.
- Accent color: A muted green (#4CAF50) to represent healthy grain and provide visual cues.
- Clean and intuitive interface with a prominent display for the live camera feed and the FDK percentage estimate.
- Use simple, recognizable icons for actions like capturing, saving, and exporting data.
- Subtle animations for loading and processing states to provide feedback to the user.

## Original User Request:
I am wondering if you can help me build an android phone app. In wheat, Fusarium Damaged Kernels (FDK) refers to kernels that have been visibly affected by Fusarium species infection, most commonly caused by Fusarium graminearum, the pathogen responsible for Fusarium Head Blight (FHB)—a major disease in wheat and other small grains. Key Characteristics of FDK: Appearance: Kernels are typically shrivelled, chalky white to pinkish in colour. They may appear lightweight, discoloured, and moldy. Often have a bleached or pinkish tinge, especially near the embryo end. In severe infections, you may see visible fungal growth on the grain. Importance:

High FDK levels are associated with reduced grain yield and quality, lower test weight, and decreased milling and baking quality. The presence of mycotoxins, especially deoxynivalenol (DON) or vomitoxin in FDKs, poses serious health risks. Grain with high FDK may be downgraded or rejected. Many countries have maximum allowable limits for FDK and DON in wheat grain intended for food or feed.

FDK is usually evaluated by visually inspecting grain samples as a percentage of total kernels in a sample and is often used as a breeding or grading criterion for resistance to FHB. This process is highly time-consuming and costly. I want to generate an AI-powered android app to scan a wheat grain sample (maybe as a thin layer in a tray or small plate using a cell phone camera to generate the percentage of FDK in that sample. I don't want to capture and store a picture, but I want to utilize the phone camera to count the FDK in the gain sample and give a percentage. It would be better if the app could store a percentage of a hundreds of samples and export the results at the end of the task in an Excel or text format. I’ll prefer a web-based approach with HTML, JavaScript, and TensorFlow.js for the AI component, wrapped in a WebView for Android to simplify cross-platform compatibility and leverage Pyodide for Python-based data processing. Please make this app to:
Use the phone’s camera to capture a live feed.
Process the feed with a pre-trained model to estimate FDK percentage.
Store 100s of sample results locally.
Export results as a CSV file (compatible with Excel). Could you please generate this kind of app?
  