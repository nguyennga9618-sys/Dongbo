export default {
  category: {
    AE: 'phone',
    BE: 'phone',
    CA_FR: 'phone',
    CL: 'phone',
    CO: 'phone',
    DE: 'phone',
    ES: 'phone',
    FR: 'phone',
    GB: 'phone',
    IT: 'phone',
    JP: 'phone',
    KR: 'phone',
    MX: 'phone',
    MY: 'phone',
    NL: 'phone',
    NO: 'phone',
    PH: 'phone',
    PL: 'phone',
    PT: 'phone',
    RU: 'phone',
    SA: 'phone',
    SG: 'phone',
    TR: 'phone',
    TW: 'phone',
    US: 'phone',
    ZA: 'phone',
  },
  tradeInDeviceIMEI: {
    AE: `
            - dialog "Your estimated trade-in value is ready!":
              - heading "Your estimated trade-in value is ready!" [level=1]
              - paragraph: By applying the Trade-in discount to your purchase, you agree to the terms and conditions of the program.
              - separator
              - separator
              - separator
              - text: Mobile Phone Apple iPhone 16 Pro Max (2024) 1 TB
              - paragraph: Estimated Trade-in Value
              - text: "(Trade-in Discount: -2,231.00 AED) *Actual trade-in value may differ from estimated trade-in value"
              - paragraph:
                - text: "Note: The Trade-In discount will be applied automatically to your order. If you fail to trade-in your old device, you will be charged the discounted amount. Trade-In is only available with full credit or debit card payment. View the full"
                - link "Trade-In T&Cs":
                  - /url: https://www.samsungtradein.ae/ae-en/terms-of-use/
              - paragraph: Enter IMEI number of your device
              - textbox "IMEI Number (15 digits)"
              - img
              - paragraph: How do I find my IMEI number?
              - paragraph: Dial *#06# to find your IMEI.
              - paragraph: Go to Settings > About phone > Status > IMEI information
              - paragraph: Option 1 Open your phone’s call screen and enter *#06#
              - paragraph: Option 2 Look for the number in a general “About Phone” section in settings
              - paragraph: Check Terms and Conditions
              - text: "*"
              - checkbox
              - paragraph:
                - text: I have read and agree to the Samsung Online Trade-in
                - link "Terms and Conditions":
                  - /url: https://www.samsungtradein.ae/ae-en/terms-of-use/
                - text: .
              - text: "*Required Field"
              - paragraph:
                - text: Please note that this is an estimated value and the final value will be given after device evaluation. For more information on our trade-in process, read the full
                - link "Samsung Online Trade-in T&C's":
                  - /url: https://www.samsungtradein.ae/ae-en/terms-of-use/
              - button "Back"
              - button "Apply Trade-in" [disabled]
              - button "Close"
        `,
    BE: `
            - dialog "Pas jouw inruilvoordeel toe":
              - heading "Pas jouw inruilvoordeel toe" [level=1]
              - text: Jouw inruilvoordeel Samsung Galaxy S24 Ultra 512GB Jouw inruilvoordeel -€369,00 Voer het IMEI nummer van jouw toestel in
              - textbox "IMEI nummer (15 cijfers)"
              - img "Imei Option Image"
              - paragraph: Hoe vind ik mijn IMEI nummer?
              - paragraph
              - paragraph
              - paragraph: Optie 1
              - paragraph:
                - text: Voer de combinatie
                - strong: "*#06#"
                - text: in op je toestel
              - paragraph: Optie 2
              - paragraph: Ga naar instellingen > info telefoon
              - heading "Algemene voorwaarden" [level=2]
              - list:
                - listitem:
                  - text: "*"
                  - checkbox
                  - paragraph:
                    - text: Ik heb de
                    - link "Algemene voorwaarden":
                      - /url: https://images.samsung.com/is/content/samsung/assets/be/actievoorwaarden/Samsung_Inruil_BE_algemene_voorwaarden.pdf
                    - text: van Samsung Inruil gelezen en ga ermee akkoord.
              - text: "* Verplicht veld Indien je niet tijdig je oude toestel verstuurt, kunnen wij je nieuwe toestel blokkeren. Bekijk de algemene voorwaarden voor meer informatie. Wees erop attent dat je na het versturen van je oude toestel, deze niet meer kunt terugkrijgen."
              - button "Terug"
              - button "Doorgaan" [disabled]
              - button "Sluiten"
        `,
    CA_FR: `
            - dialog "Votre valeur de reprise estimée a été calculée":
              - heading "Votre valeur de reprise estimée a été calculée" [level=1]
              - separator
              - separator
              - separator
              - heading "Samsung Galaxy S24 Ultra 5G 512GB Titanium Orange" [level=2]
              - separator
              - text: "Valeur de Reprise Totale Estimée (Valeur de reprise estimée: 450,00 $) * La valeur de reprise réelle peut différer de la valeur de reprise estimée pour diverses raisons. Tous les appareils internationaux ne sont pas éligibles au programme de reprise. Voir les"
              - link "FAQ du programme de reprise":
                - /url: https://www.samsung.com/ca_fr/trade-in/#faqs
              - text: pour les appareils internationaux acceptés. Les appareils internationaux repris sont soumis à une réduction de la valeur estimée de la reprise.
              - heading "Comment puis-je trouver mon numéro IIEM?" [level=3]
              - img
              - paragraph: Option 1
              - paragraph: Saisissez *#06# pour trouver votre IIEM
              - paragraph: Option 2
              - paragraph: Allez dans les paramètres de votre appareil et recherchez IIEM
              - paragraph: Option 3
              - paragraph: Vérifiez le dos de l'appareil ou l'emballage de l'appareil pour localiser l'IIEM
              - paragraph: IIEM de l'appareil repris
              - 'textbox "Numéro IIEM: (15 doits)"'
              - paragraph: Pour appliquer la valeur de reprise estimée à votre achat, veuillez lire et accepter les conditions générales du programme ci-dessous.
              - text: "*"
              - checkbox
              - paragraph:
                - text: J’ai lu et j’accepte les
                - link "conditions générales":
                  - /url: http://pages.samsung.com/ca/promotions/French/SamsungTradeInProgram_TermsofUse_FR.pdf
                - text: d’utilisation du programme de reprise Samsung (« Conditions générales »).
              - paragraph: Je comprends et j’accepte que, si je n’envoie pas mon appareil de reprise ou que si l’état de l’appareil diffère sensiblement de celui que j’ai présenté comme étant exact à l’aide de l’outil d’échange, ma transaction d’échange peut être assujettie à des frais de non-retour, à des frais de condition de l’appareil ou au rejet des frais de valeur ajustée, selon le cas, et comme indiqué plus en détail à la section 11 et à la section 12 des Conditions générales de reprise. Ces frais peuvent aller jusqu’à concurrence de la valeur de reprise et de tout crédit de reprise promotionnel applicable déduite du coût de l’appareil acheté, comme indiqué plus en détail ci-dessus. Ces frais seront appliqués à mon mode de paiement original dans les 60 jours à compter de la date finale de l’évaluation, comme Assurant vous l’a communiqué, ou bien, si votre appareil n’est pas reçu du tout, dans les 60 jours à compter de l’envoi du courriel de confirmation par Assurant. Si mon mode de paiement initial n’est plus valide, j’accepte de fournir à Samsung un autre mode de paiement pour les frais applicables rapidement dès que cela sera demandé. Toutes les conditions énoncées ont le sens qui leur est attribué dans les Conditions générales de reprise.
              - paragraph:
                - text: Le but du Programme est de vous offrir la valeur de reprise de votre appareil usagé lorsque vous achetez un nouvel appareil Samsung. Samsung Electronics Canada Inc. (« Samsung ») vous fournit L’outil de cotation de reprise (l’« Outil »), à vous, un consommateur (le « Consommateur », « vous » ou « votre ») en relation avec le programme. Cet Outil et l'ensemble de son contenu, de ses caractéristiques et de sa fonctionnalité sont la propriété de Samsung et sont gérés par elle. Toutefois, le fournisseur tiers de Samsung, Assurant Services Canada Inc. (« Assurant »), est responsable de fournir les étiquettes d'expédition, d'inspecter tous les appareils, d'évaluer et de déterminer la valeur de reprise finale. Toutes les transactions de reprise peuvent être assujetties à des frais de non-retour, des frais de condition de l’appareil ou le rejet des frais de valeur ajustée, selon le cas, et comme indiqué à la section 11 et à la section 12 des
                - link "conditions générales":
                  - /url: https://pages.samsung.com/ca/promotions/French/SamsungTradeInProgram_TermsofUse_FR.pdf
                - text: du programme.
              - button "Arrière"
              - button "Appliquer L'échange" [disabled]
              - button "Fermer"
        `,
    CL: `
            - dialog "¡Casi listo! Confirma Recicla y Ahorra":
              - heading "¡Casi listo! Confirma Recicla y Ahorra" [level=1]
              - separator
              - separator
              - separator
              - text: Resumen
              - heading "Smartphone" [level=2]
              - heading "Samsung | GALAXY A56 5G | 128 GB" [level=2]
              - separator
              - text: "Recicla y Ahorra Total: $83.000 (Valor máximo a recibir: $83.000) (Descuento adicional: $0)"
              - paragraph: Ingresa IMEI de tu equipo
              - textbox "IMEI (15 dígitos)"
              - img
              - text: "Encuentra tu IMEI Opción 1 Marca en tu teléfono *#06# Opción 2 Ir a ajustes > Generales > Acerca del teléfono Confirmar Términos y Condiciones: *"
              - checkbox
              - paragraph:
                - text: He leído y acepto los
                - link "Términos y Condiciones":
                  - /url: https://www.samsung.com/cl/trade-in/terms-and-conditions/
                - text: de Recicla y Ahorra.
              - paragraph: "*El valor máximo a recibir es un valor referencial y, al momento de la compra, pagarás el precio total de tu nuevo producto. Un asesor de Recicla y Ahorra de nuestro proveedor oficial se comunicará contigo para iniciar el proceso de evaluación de tu equipo confirmando el valor final a recibir. **Una vez confirmado el valor a recibir por tu producto antiguo y recibidos los datos necesarios para la transferencia, la devolución será procesada en un máximo de 3 días hábiles. ***Recicla y Ahorra no es acumulable con Lleva y Prueba. En caso de que sea agregado, no podrás hacer uso del otro programa."
              - button "Regresar"
              - button "Agregar" [disabled]
              - button "Cerrar"
        `,
    CO: `
            - dialog "¡Casi listo! Por favor ingresa el IMEI de tu equipo":
              - heading "¡Casi listo! Por favor ingresa el IMEI de tu equipo" [level=1]
              - paragraph: "Completa la información y recibe una oferta por tu equipo usado:"
              - separator
              - separator
              - separator
              - separator
              - heading "SAMSUNG | Samsung Galaxy Z Fold6 5G, 1TB" [level=2]
              - separator
              - text: Valor estimado -$ 2.184.900 *Precio estimado del producto
              - paragraph: ¿Cómo encontrar el IMEI?
              - img
              - paragraph: Digita *#06# desde el teléfono o ingresa en configuración > General > Información de IMEI.
              - paragraph: El número serial lo podrás ver en la parte trasera o desde la configuración de tu equipo.
              - paragraph
              - text: Por favor ingresa el imei o el serial
              - textbox "Por favor ingresa el imei o el serial":
                - /placeholder: IMEI o el Serial
              - paragraph: Si tu equipo no se encuentra en las opciones indicadas, no será elegible para el programa y, por lo tanto, no recibirás ninguna oferta ni cashback por el mismo. Aplican TyC.
              - button "Regresar"
              - button "Continuar" [disabled]
              - button "Cerrar"
        `,
    FR: `
        - dialog "Saisissez le numéro IMEI ou Numéro de série de votre ancien appareil":
          - heading "Saisissez le numéro IMEI ou Numéro de série de votre ancien appareil" [level=1]
          - text: "SMARTPHONE Galaxy S25 Ultra 1To Remise totale appliquée: 700,00€600,00€ de valeur de reprise de votre ancien appareil +100,00€ de bonus reprise * La valeur finale de la remise peut varier par rapport à l'estimation"
          - paragraph: Trouvez votre numéro de série
          - paragraph: Méthode
          - paragraph: Accédez à la section Paramètres > Général > À propos de votre appareil.
          - paragraph: Saisissez votre IMEI
          - textbox "IMEI (15 caractères)"
          - text: "*"
          - checkbox
          - paragraph:
            - text: En cochant cette case, je certifie que l'IMEI ou numéro de série indiqué correspond à mon ancien appareil. Dans le cas où les informations que j'ai saisies seraient incorrectes, les
            - link "Conditions Générales de Reprise":
              - /url: https://tradein.evollis.com/conditions-generales-de-reprise
            - text: "seront appliquées. Le numéro d'IMEI de votre ancien mobile est collecté par Samsung Electronics France pour le compte d'Evollis, responsable de traitement. Cette information, indépendante de l'estimation de la valeur de l'appareil, est nécessaire pour son identification. Plus d’informations sur :"
            - link "https://tradein.evollis.com/conditions-generales-de-reprise":
              - /url: https://tradein.evollis.com/conditions-generales-de-reprise
            - text: .Vous disposez d'un droit d'accès, de rectification, de suppression et de portabilité sur vos données personnelles. Vous avez également le droit de vous opposer aux traitements réalisés ou d'en demander la limitation. Enfin, vous disposez du droit d'introduire une réclamation auprès de la CNIL.
            - paragraph: "*Obligatoire"
          - paragraph:
            - paragraph:
              - text: Si vous n’envoyez pas votre ancien appareil dans un délai de 7 jours après réception de votre nouvel appareil Samsung ou que l'ancien appareil réceptionné ne correspond pas aux informations que vous avez saisies, c’est-à-dire que l’état diagnostiqué s’avère non conforme à votre estimation en ligne, un nouveau montant de reprise vous sera proposé. L’acte de reprise ne deviendra définitif qu’à l’issue de l’acceptation expresse du nouveau montant de reprise par le client ou à défaut d’opposition à celui-ci dans un délai de 7 jours sous réserve de la prise de connaissance effective des courriels d’information, voir
              - link "Conditions Générales de Reprise":
                - /url: https://tradein.evollis.com/conditions-generales-de-reprise.
              - text: .
          - button "Retour"
          - button "Continuer" [disabled]
          - button "Fermer"
    `,
    GR: `
        - dialog "Σχεδόν τελειώσατε! Παρακαλούμε εισάγετε τον ΙΜΕΙ αριθμό σας ή τον σειριακό αριθμό³":
          - heading "Σχεδόν τελειώσατε! Παρακαλούμε εισάγετε τον ΙΜΕΙ αριθμό σας ή τον σειριακό αριθμό³" [level=1]
          - text: Εκτιμώμενη αξία Trade In.*
          - heading "Samsung Galaxy S25 Ultra 5G 1TB S938B" [level=2]
          - text: "Εκτιμώμενη αξία Trade In Συνολικό Ποσό Trade-in : 523,00 € * Η τελική αξία επιστροφής της παλιάς σας συσκευής ενδέχεται να διαφέρει της αρχικής εκτιμώμενης αξίας βάσει της αξιολόγησης της παλιάς σας συσκευής από τη Foxway. Λάβετε υπόψη ότι ο τιμοκατάλογος της Foxway υπόκειται σε αλλαγή, συνεπώς και η εκτιμώμενη αξία δεν είναι εγγυημένη και μπορεί να αλλάξει μετά από κάποιο καιρό."
          - paragraph: Πού μπορώ να βρω τον αριθμό ΙΜΕΙ ή το σειριακό αριθμό της συσκευής;
          - paragraph
          - paragraph: Επιλογή 1
          - paragraph: Ανοίξτε την εφαρμογή της κλήσης της συσκευής σας και πληκτρολογήστε *#06#
          - paragraph: Επιλογή 2
          - paragraph: Μπείτε στις Ρυθμίσεις > Πληροφορίες για το τηλέφωνο / Tablet / ρολόι (αναλογα με τη συσκευή σας).
          - paragraph: Συμπληρώστε τον αριθμό ΙΜΕΙ ή το σειριακό αριθμό της συσκευής.**
          - textbox "Αριθμός ΙΜΕΙ (15 ψηφία)"
          - text: "** H συμπλήρωση του IMEI ή του σειριακού αριθμού της παλιάς σας συσκευής απαιτείται για την επαλήθευσή της."
          - paragraph:
            - paragraph:
              - text: "(1) Το πρόγραμμα Trade-In παρέχεται από την εταιρεία FOXWAY OÜ, με έδρα το Killustiku Põik 1, Vahi 60534, κομητεία Tartu, Εσθονία, εγγεγραμμένη στην Εσθονία με αριθμό εταιρείας 12703942. Μπορείτε να επικοινωνείτε με τη Foxway στην ηλεκτρονική διεύθυνση: helpdesk.gr@foxway.com, Δευτέρα-Παρασκευή, όλο το 24ωρο. Ο εκτιμώμενος χρόνος που ένας εκπρόσωπος της Foxway θα σας απαντήσει είναι 24 ώρες από τη λήψη του email σας. (2) Διαβάστε προσεκτικά τους όρους του προγράμματος Trade In της Foxway που μπορείτε να βρείτε"
              - link "εδώ":
                - /url: https://samsungonline-gr.foxway.tech/%CE%B3%CE%B5%CE%BD%CE%B9%CE%BA%CE%BF%CE%AF-%CF%8C%CF%81%CE%BF%CE%B9-%CE%BA%CE%B1%CE%B9-%CF%80%CF%81%CE%BF%CF%8B%CF%80%CE%BF%CE%B8%CE%AD%CF%83%CE%B5%CE%B9%CF%82-%CF%84%CE%BF%CF%85-%CF%80%CF%81%CE%BF/
              - text: . Πρέπει να τηρείτε κατά γράμμα τη διαδικασία και ιδιαίτερα τις προθεσμίες που θέτει η Foxway για την πραγματοποίηση του Trade-In. Συμπληρώστε με μεγάλη προσοχή και ακρίβεια τα στοιχεία που θα χρειαστούν στο επόμενο στάδιο. Σε περίπτωση που τα στοιχεία που υποβάλατε κατά την καταχώριση του αιτήματός σας για Trade-In είναι λανθασμένα ή θέλετε να ενημερώσετε τη Foxway για οποιαδήποτε αλλαγή αναφορικά με το αίτημά σας, πρέπει να επικοινωνήσετε άμεσα με τη Foxway στο helpdesk.gr@foxway.com. Λάβετε υπόψη ότι το αίτημα Trade-In υποβάλλεται μόνο κατά την αγορά ενός επιλέξιμου προϊόντος από το Samsung eshop, συνεπώς δεν υπάρχει δυνατότητα επαναληπτικής ή χωριστής υποβολής του. (3) To αίτημά σας για Trade-In ακυρώνεται αυτόματα εάν δεν παραδώσετε την παλιά σας συσκευή σε κάποιο από τα σημεία παράδοσης της συνεργαζόμενης με τη Foxway εταιρείας courier, εντός 14 ημερών, από τη λήψη της επιβεβαίωσης του αιτήματός σας για Trade-In από τη Foxway. Επίσης, εάν η αποστολή σας περιέχει μια συσκευή διαφορετική από αυτή που δεν έχετε καταχωρίσει για Trade-In, αυτή σας επιστρέφεται από τη Foxway και τo αίτημά σας για Trade-In ακυρώνεται αυτόματα. (4) Τα προσωπικά δεδομένα σας που συμπληρώνετε στο Samsung eshop διαβιβάζονται στην εταιρεία FOXWAY OÜ, με έδρα το Killustiku Põik 1, Vahi 60534, κομητεία Tartu, Εσθονία, εγγεγραμμένη στην Εσθονία με αριθμό εταιρείας 12703942, η οποία παρέχει το Πρόγραμμα Trade-In και λειτουργεί ως Υπεύθυνος Επεξεργασίας για να μπορέσει να σας παρέχει το πρόγραμμα Trade-In. Για να πληροφορηθείτε για τον τρόπο που η Foxway επεξεργάζεται τα προσωπικά σας δεδομένα μπορείτε να ανατρέξετε στην
              - link "Πολιτική Απορρήτου":
                - /url: https://samsungonline-gr.foxway.tech/wp-content/uploads/2024/10/privacy-policy-greek_final.pdf
              - text: της Foxway. (5) Για πληροφορίες σχετικά με τους όρους επεξεργασίας των δεδομένων σας από τη Samsung Electronics Ελλας, δείτε την
              - link "Πολιτική Απορρήτου":
                - /url: https://www.samsung.com/gr/info/privacy/local/
              - text: .
          - button "Πίσω"
          - button "Επόμενο" [disabled]
          - button "Κλείσιμο"
    `,
    PT: `
        - dialog "Introduzir o IMEI do seu antigo dispositivo":
          - heading "Introduzir o IMEI do seu antigo dispositivo" [level=1]
          - heading "Introduza o IMEI se tiver um dispositivo 3G/4G/5G ou um número de série se tiver um dispositivo Wi-Fi" [level=2]
          - heading "Samsung Galaxy S23+ | 512GB" [level=2]
          - text: Valor de retoma -334,00 €
          - paragraph: Reembolso
          - text: "*Lembre-se que a avaliação final do dispositivo a entregar, efectuada pela World Business SRL, pode ser diferente da avaliação estimada. Quando receberem o dispositivo e, após análise, entrarão em contacto consigo para lhe comunicar a avaliação final."
          - paragraph: Encontrar o seu número IMEI
          - img
          - paragraph: Opção 1
          - paragraph: Se o seu dispositivo não tiver ligação Wi-Fi, pode procurar o número de série na parte de trás
          - paragraph: Opção 2
          - paragraph: Se o seu dispositivo não tiver ligação Wi-Fi, pode procurar o número de série na parte de trás
          - paragraph
          - paragraph
          - paragraph: Introduza o seu número IMEI *
          - textbox "Número IMEI (15 dígitos) ou Número de série (12 caracteres)"
          - paragraph:
            - text: Note que, quando simula a valorização do seu dispositivo antigo, se trata de uma estimativa. O valor de retoma pode ser ajustado quando a World Business concluir a sua avaliação final. Recomendamos que leia as
            - link "Perguntas Frequentes":
              - /url: https://www.samsung.com/pt/campanha-retomas/#Accordion_Mobile
            - text: e a nossa
            - link "Política de Privacidade":
              - /url: https://www.samsung.com/pt/info/privacy/
          - button "Voltar"
          - button "Continuar" [disabled]
          - button "Fechar"
    `,
    SG: `
        - dialog "Is your device in good condition?":
          - heading "Is your device in good condition?" [level=1]
          - separator
          - separator
          - separator
          - paragraph: "Is your device: (i) able to power on; (ii) free from issues (e.g., liquid damage, jailbreak, use of unauthorised parts, etc.); and (iii) not locked in such a way that it is not usable (e.g., Knox Guard)?"
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Does your device’s screen(s) have less than four (4) visible scratches that are each less than 3mm in length?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Does your device have any screen issues such as cracks and/or chips?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Does the body of your device have less than four (4) visible scratches that are each less than 3mm in length?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Does the body of your device have any cracks, chips and/or dents?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Are your device’s card slots and connectivity sensors (e.g., NFC, Bluetooth, WiFi, GPS, proximity) working normally?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Are your device’s speakers, microphones, buttons, facial and/or fingerprint sensors functioning properly and free from issues such as battery bloating?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Are your device’s front and rear cameras functioning properly without any blackspots or issues?
          - radiogroup:
            - radio "No"
            - text: "No"
            - radio "Yes" [checked]
            - text: "Yes"
          - text: Tooltip
          - paragraph: Help us to further validate your trade-in device
          - paragraph: Enter IMEI number of your device (or if you have a Wi-Fi only device, enter the serial number)
          - textbox
          - img "Trade In IMEI"
          - paragraph: How do I find my IMEI number?
          - paragraph: Open your device"s call screen and enter *#06# or look for the number in a general “About” section in settings
          - paragraph: How do I find my serial number?
          - paragraph: "Go to your device \\"About\\" settings or device packaging to locate the serial number. Please enter the serial number without any spaces or special characters (e.g. / , -, #, :, @, ~, ^)"
          - paragraph:
            - text: Please refer to the
            - link "Samsung Trade-In Page":
              - /url: https://www.samsung.com/sg/shop-faq/trade-in/
            - text: for more information as well as the terms and conditions. We use your IMEI or serial number to check whether you are a New Galaxy Club member and eligible for this trade-in offer. See our
            - link "Privacy Policy":
              - /url: https://www.samsung.com/sg/info/privacy/
            - text: for how we handle your personal data. If you agree, please proceed with entering your IMEI or serial number.
          - button "Back"
          - button "Continue" [disabled]
          - button "Close"
    `,
    TH: `
        - dialog "ระบุหมายเลข IMEI ของท่าน (หากเป็นอุปกรณ์ที่เป็นประเภท Wi-Fi only ให้ระบุ Serial Number)":
          - heading "ระบุหมายเลข IMEI ของท่าน (หากเป็นอุปกรณ์ที่เป็นประเภท Wi-Fi only ให้ระบุ Serial Number)" [level=1]
          - separator
          - separator
          - separator
          - separator
          - paragraph: วิธีการเช็ค IMEI
          - img
          - paragraph: ตรวจสอบ IMEI 1 ของคุณง่ายๆ เพียงกด *#06# หรือ ตั้งค่า > ทั่วไป > เกี่ยวกับ และตรวจสอบเลข IMEI 1
          - paragraph: วิธีที่ 1
          - paragraph: เพียงกด *#06# หรือ ตั้งค่า > ทั่วไป > เกี่ยวกับ และตรวจสอบเลข IMEI 1
          - paragraph: วิธีที่ 2
          - paragraph: สามารถเช็คได้ที่สติ๊กเกอร์บนโทรศัพย์ขอคุณ
          - paragraph: กรุณากรอก IMEI
          - textbox "กรอก IMEI 15 หลักของคุณ"
          - paragraph:
            - text: เงื่อนไขและข้อกำหนดโปรโมชั่นเก่าแลกใหม่ (Trade-In)
            - list:
              - listitem:
                - text: ลูกค้ารับรองว่าลูกค้าเป็นเจ้าของโทรศัพท์มือถือหรือแท็บแล็ตหรืออุปกรณ์อื่นใดตามที่บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัดกำหนดที่นำมาเข้าร่วมโปรโมชั่นเก่าแลกใหม่ (“สินค้าเครื่องเก่า”) และมีสิทธิ์ในการนำสินค้าเครื่องเก่ามาเข้าร่วมโปรโมชั่นเก่าแลกใหม่
                - paragraph: ลูกค้าสามารถนำอุปกรณ์แล็ปท็อปมาเข้าร่วมโครงการเก่าแลกใหม่ได้ ภายใต้เงื่อนไขพิเศษดังต่อไปนี้
                - list:
                  - listitem: การนำอุปกรณ์แล็ปท็อปมาเข้าโครงการเก่าแลกใหม่สามารถทำได้เฉพาะภายในระยะเวลาตั้งแต่ วันที่ 17 พฤศจิกายน 2568 ถึงวันที่ 30 พฤศจิกายน 2568 เท่านั้น
                  - listitem: สินค้าเครื่องใหม่จะสามารถจัดส่งได้เฉพาะวิธีการจัดส่งตามที่อยู่จัดส่งเท่านั้น ไม่สามารถจัดส่งโดยการรับสินค้าหน้าร้านได้
                  - listitem: บริษัท ขอสงวนสิทธิ์ในการยกเลิกคำสั่งซื้อสินค้าในทุกกรณีหากลูกค้าเลือกจัดส่งโดยการไปรับสินค้าหน้าร้าน
                  - listitem: เงื่อนไขในข้อ 1.1 นี้ มีผลเฉพาะกับการนำอุปกรณ์แล็ปท็อปมาเข้าโครงการเก่าแลกใหม่ภายในระยะเวลาที่กำหนดข้างต้นเท่านั้น ทั้งนี้ เป็นไปตามเงื่อนไขและข้อกำหนดโปรโมชั่นเก่าแลกใหม่ (Trade-In) และเงื่อนไขและข้อกำหนดโปรโมชั่นเก่าแลกใหม่เพิ่มเติมด้านล่าง โดยที่ข้อกำหนดที่เกี่ยวข้องกับการรับสินค้าหน้าร้าน จะไม่นำมาปรับใช้กับการนำอุปกรณ์แล็ปท็อปมาเข้าร่วมโครงการ
              - listitem:
                - text: เงื่อนไขโปรโมชั่นเก่าแลกใหม่ จำกัดสิทธิในการขายสินค้าเครื่องเก่าสูงสุด 1 เครื่องต่อการซื้อโทรศัพท์มือถือหรือแท็บแล็ตเครื่องใหม่ 1 เครื่อง (“สินค้าเครื่องใหม่”) โดยราคาประเมินและเงื่อนไขการรับซื้อเป็นไปตามที่บริษัท รีโมบี เทคโนโลยีส์ จำกัด (“บริษัทผู้รับซื้อ”) กำหนด
                - paragraph:
                  - text: ตรวจสอบรายละเอียดเพิ่มเติมที่
                  - link "https://www.samsung.com/th/tradeinpromotion/":
                    - /url: https://www.samsung.com/th/tradeinpromotion/
                  - text: ทั้งนี้ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ไม่ได้มีส่วนในการรับซื้อสินค้าเครื่องเก่า บริการทั้งหมดเป็นของบริษัทผู้รับซื้อ ตรวจสอบรายละเอียดเพิ่มเติมที่
                  - link "https://www.remobie.com":
                    - /url: https://www.remobie.com
              - listitem: เงื่อนไขการรับซื้อและราคาซื้อขายสินค้าเครื่องเก่าดำเนินการโดยบริษัทผู้รับซื้อภายใต้บริการและเงื่อนไขที่บริษัทผู้รับซื้อกำหนด
              - listitem: บริษัทผู้รับซื้อขอสงวนสิทธิ์ในการเป็นผู้พิจารณามูลค่าและสภาพของสินค้าเครื่องเก่าภายใต้ดุลยพินิจจากพนักงานผู้ตรวจสอบของบริษัทผู้รับซื้อ โดยในการเข้าร่วมโปรโมชั่นเก่าแลกใหม่ ถือว่าลูกค้าตกลงยอมรับราคาที่บริษัทผู้รับซื้อกำหนดแล้ว
              - listitem:
                - text: ลูกค้ายอมรับว่าราคาประเมินของสินค้าเครื่องเก่าที่ทำการประเมินระหว่างการสั่งซื้อ บน
                - link "https://www.samsung.com/th":
                  - /url: https://www.samsung.com/th
                - text: ไม่ใช่ราคาสุทธิและเป็นราคาที่กำลังรอการประเมินสินค้าเครื่องเก่า และบริษัทผู้รับซื้อจะไม่รับประกันราคาสุทธิจนกว่าจะได้ตรวจสอบสินค้าเครื่องเก่าอย่างเป็นทางการ โดยบริษัทผู้รับซื้อขอสงวนสิทธิ์ปฏิเสธการรับสินค้าเครื่องเก่าหรือเปลี่ยนแปลงราคาสุทธิด้วยเหตุผลใดๆ หากการประเมินสินค้าเครื่องเก่าอย่างเป็นทางการพบว่าสภาพของสินค้าเครื่องเก่าไม่เป็นไปตามที่ลูกค้าได้ประเมินในขั้นตอนสั่งซื้อ ตามดุลยพินิจของบริษัทผู้รับซื้อแต่เพียงผู้เดียว
              - listitem:
                - text: หากสินค้าเครื่องเก่าของลูกค้ามีรอยร้าวหรือรอยแตก สามารถนำไปที่ Samsung Experience Store หรือ ร้านค้าที่ร่วมรายการ ตรวจสอบศูนย์บริการที่ร่วมรายการได้ที่
                - link "https://www.samsung.com/th/samsung-experience-store/locations/":
                  - /url: https://www.samsung.com/th/samsung-experience-store/locations/
                - text: เพื่อตรวจสอบและประเมินราคารับซื้อได้ ราคาและเงื่อนไขเป็นไปตามที่บริษัทผู้รับซื้อกำหนด
              - listitem: สินค้าเครื่องเก่าของลูกค้าต้องสามารถลงชื่อออก (Sign out) จากบัญชีทั้งหมดได้ เช่น บัญชี Google หรือ Samsung Account เป็นต้น
              - listitem: บริษัทผู้รับซื้อ และ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ไม่สามารถดำเนินการหรือรับผิดชอบในการถ่ายโอนข้อมูลจากสินค้าเครื่องเก่าไปยังโทรศัพท์เครื่องใหม่ได้ ลูกค้าต้องทำการสำรองข้อมูลของตนก่อนวันที่ส่งมอบสินค้าเครื่องเก่าให้แก่บริษัทผู้รับซื้อ
              - listitem: ลูกค้ายอมรับว่าลูกค้าเป็นผู้รับผิดชอบในการลบและ/หรือสำรองข้อมูลของลูกค้าในสินค้าเครื่องเก่า และ ลูกค้ายืนยันว่าข้อมูลทั้งหมดในสินค้าเครื่องเก่าจะถูกลบก่อนส่งมอบให้แก่บริษัทผู้รับซื้อ ทั้งนี้ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ไม่มีส่วนรับผิดชอบเกี่ยวกับข้อมูลที่ยังอยู่ในสินค้าเครื่องเก่าทุกประการ
              - listitem: บริษัทผู้รับซื้อ และ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ขอสงวนสิทธิ์ที่จะไม่คืนสินค้าเครื่องเก่า หลังจากลูกค้ารับเงินและ/หรือส่วนลด และทางบริษัทผู้รับซื้อได้รับสินค้าเครื่องเก่าเป็นที่เรียบร้อยแล้ว ไม่ว่าจะด้วยเหตุผลใดๆ
              - listitem:
                - text: หากลูกค้ามีการปฏิเสธการสั่งซื้อ ยกเลิก หรือคืนสินค้าโทรศัพท์มือถือหรือแท็บแล็ตซัมซุงที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ โดยในคำสั่งซื้อมีสินค้าอื่นรวมอยู่ด้วย ลูกค้าจำเป็นต้องคืนทั้งคำสั่งซื้อ ไม่สามารถแยกคืน (partial return) ได้ ลูกค้าสามารถตรวจสอบเงื่อนไขการส่งคืนสินค้าเพิ่มเติมได้ที่
                - link "https://www.samsung.com/th/shop-faq/returns-and-cancellations/return-policy/":
                  - /url: https://www.samsung.com/th/shop-faq/returns-and-cancellations/return-policy/
              - listitem:
                - text: การรับประกันสินค้าเป็นไปตามที่ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด กำหนด โปรดตรวจสอบรายละเอียดที่
                - link "https://www.samsung.com/th/support/warranty/":
                  - /url: https://www.samsung.com/th/support/warranty/
                - text: ในส่วนของ Samsung Care+ โปรดตรวจสอบรายละเอียดและเงื่อนไขได้ที่
                - link "https://www.samsung.com/th/offer/samsung-care-plus/":
                  - /url: https://www.samsung.com/th/offer/samsung-care-plus/
              - listitem: รายการส่งเสริมการขายนี้ไม่สามารถโอนสิทธิให้ผู้อื่น ซื้อขาย หรือแลกเปลี่ยนเป็นเงินสด ส่วนลด หรือสิ่งของอื่นได้
              - listitem: ในการเข้าร่วมโปรโมชั่นเก่าแลกใหม่นี้ ถือว่าลูกค้ายินยอมให้บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด บริษัทผู้รับซื้อ และพาร์ทเนอร์ของบริษัทผู้รับซื้อเก็บรวบรวม ใช้ หรือเปิดเผยข้อมูลส่วนบุคคลของลูกค้า ได้แก่ ชื่อ นามสกุล อายุ หมายเลขบัตรประจำตัวประชาชน ข้อมูลตามบัตรประชาชน เบอร์โทรศัพท์ และเลข IMEI ("ข้อมูลส่วนบุคคล") เพื่อวัตถุประสงค์ในการดำเนินรายการส่งเสริมการขายเก่าแลกใหม่ เท่านั้น โดยลูกค้าตกลงยินยอมให้บริษัทผู้รับซื้อ เก็บรักษาข้อมูลส่วนบุคคลของลูกค้า ตราบเท่าที่วัตถุประสงค์ของการนำข้อมูลดังกล่าวไปใช้ยังคงมีอยู่
              - listitem: หากบริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ตรวจพบว่ามีการทุจริต หรือมีการกรอกรายละเอียดที่ผิดพลาด หรือทำผิดเงื่อนไข จะถือว่าลูกค้าหมดสิทธิในการได้รับของสมนาคุณ หรือสิทธิพิเศษทั้งหมด หรือหากบริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ได้มีการให้สิทธิแก่ลูกค้าแล้ว บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ขอสงวนสิทธิ์ในการเรียกค่าเสียหายจากลูกค้า
              - listitem: ในกรณีที่ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ตรวจสอบและพบการกระทำใดๆ ที่เข้าข่ายทุจริต หรือทำผิดเงื่อนไข ทางบริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด มีสิทธิที่จะปฎิเสธการรับซื้อสินค้าเครื่องเก่าของลูกค้า และยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ได้ ทั้งนี้ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ขอสงวนสิทธิ์ในการดำเนินคดีตามกระบวนการทางกฎหมาย หากตรวจสอบและพบว่าลูกค้ามีความประสงค์ที่กระทำความทุจริตจริง
              - listitem: กรณีมีข้อพิพาทให้ถือว่าคำตัดสินของบริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ถือเป็นที่สิ้นสุด
              - listitem:
                - text: ลูกค้าสามารถตรวจสอบรายละเอียดเงื่อนไขการรับซื้อเครื่องเก่าเพิ่มเติมได้ที่ Call Center 02-460-9595 ทุกวัน ระหว่างเวลา 11.00 น. – 20.30 น. และ
                - link "https://www.samsung.com/th/tradeinpromotion/":
                  - /url: https://www.samsung.com/th/tradeinpromotion/
              - listitem: หากลูกค้ามีข้อสงสัยหรือสอบถามเกี่ยวกับรายละเอียดสินค้า ติดต่อ Call Center เบอร์ 1282 ระหว่างเวลา 8.00 น. – 22.00 น.
            - text: เงื่อนไขและข้อกำหนดโปรโมชั่นเก่าแลกใหม่เพิ่มเติม (เฉพาะลูกค้าที่ซื้อสินค้าผ่าน
            - link "https://www.samsung.com/th":
              - /url: https://www.samsung.com/th
            - text: เท่านั้น) สำหรับพื้นที่จัดส่งภายในเขตกรุงเทพมหานคร, นครปฐม, นนทบุรี, ปทุมธานี และสมุทรปราการ หรือรับเครื่องใหม่พร้อมแลกเครื่องเก่าในวันเดียวกันที่ Samsung Experience Store หรือ ศูนย์บริการ (Samsung Service Center)
            - list:
              - listitem:
                - text: ในกรณีที่ลูกค้าที่อยู่นอกพื้นที่จัดส่งภายในเขตกรุงเทพมหานคร, นครปฐม, นนทบุรี, ปทุมธานี และสมุทรปราการ ต้องการนำโทรศัพท์มือถือหรือแท็บแล็ตที่นำมาเข้าร่วมโปรโมชั่นเก่าแลกใหม่จะต้องทำคำสั่งซื้อที่
                - link "https://www.samsung.com/th":
                  - /url: https://www.samsung.com/th
                - text: ให้เสร็จสิ้นสมบูรณ์ และสามารถไปรับสินค้าเครื่องใหม่ที่ Samsung Experience Store หรือ ศูนย์บริการ ตามที่ปรากฎในเว็บไซต์ข้างต้น
              - listitem: ในวันที่พนักงานของบริษัทผู้รับซื้อเข้าไปรับสินค้าเครื่องเก่า ณ วัน/เวลา/สถานที่ที่ลูกค้าระบุ หรือในวันที่ลูกค้าทำการรับเครื่องใหม่พร้อมแลกเครื่องเก่าที่ Samsung Experience Store หรือ ศูนย์บริการ ลูกค้าต้องสามารถยืนยันตัวตนซึ่งตรงกับบัตรประจำตัวประชาชนได้ ทั้งนี้ หากลูกค้าไม่สามารถยืนยันตัวตนได้ หรือรายละเอียดของลูกค้าไม่ตรงกับบัตรประชาชน บริษัทผู้รับซื้อขอสงวนสิทธิ์ที่จะไม่รับสินค้าเครื่องเก่า และยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่
              - listitem: หากลูกค้าไม่สามารถส่งมอบสินค้าเครื่องเก่าให้แก่บริษัทผู้รับซื้อได้ไม่ว่าด้วยสาเหตุใดก็ตาม บริษัทผู้รับซื้อมีสิทธิ์ในการยกเลิกส่วนลดที่เกิดจากโปรโมชั่นเก่าแลกใหม่ รวมถึงการยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ได้ทันที ทั้งนี้ กรณีลูกค้าถูกยกเลิกคำสั่งซื้อสินค้าแล้ว ให้ถือว่าคำสั่งซื้อทั้งรายการ ซึ่งรวมถึงสิทธิ์ประโยชน์ใดๆ ในคำสั่งซื้อนั้นจะถูกยกเลิกทั้งหมดด้วย
              - listitem: ในกรณีที่พนักงานของบริษัทผู้รับซื้อเข้าไปรับสินค้าเครื่องเก่า ณ วัน/เวลา/สถานที่ที่ลูกค้าระบุ หากสภาพของสินค้าเครื่องเก่าไม่ตรงตามสภาพที่ลูกค้าระบุในการประเมินระหว่างการสั่งซื้อ บริษัทผู้รับซื้ออาจมีการเรียกเก็บเงินส่วนต่างระหว่างมูลค่าสินค้าเครื่องเก่าตามสภาพจริงในขณะส่งมอบกับมูลค่าจากการประเมินระหว่างการสั่งซื้อตามโปรโมชั่นเก่าแลกใหม่ หรืออาจปฏิเสธการรับซื้อสินค้าเครื่องเก่าของลูกค้าและยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ได้ ทั้งนี้ หากลูกค้าปฏิเสธการชำระเงินส่วนต่างดังกล่าว ให้ถือว่าเป็นการยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ด้วย โดยกรณีที่คำสั่งซื้อถูกยกเลิกไม่ว่าจากกรณีใด ให้ถือว่าคำสั่งซื้อทั้งรายการ ซึ่งรวมถึงสิทธิประโยชน์ใดๆ ในคำสั่งซื้อนั้นจะถูกยกเลิกทั้งหมดด้วย
              - listitem: ในกรณีที่พนักงานของบริษัทผู้รับซื้อเข้าไปรับสินค้าเครื่องเก่า ณ วัน/เวลา/สถานที่ที่ลูกค้าระบุ ลูกค้าจะไม่สามารถยกเลิกหรือเปลี่ยนแปลงแก้ไขข้อมูลใด ๆ หลังจากยืนยันคำสั่งซื้อได้ ทั้งนี้ผู้ขนส่งของบริษัทผู้รับซื้อจะติดต่อลูกค้าเพื่อนัดหมายการส่งสินค้าเครื่องใหม่ตามคำสั่งซื้อ ลูกค้าสามารถขอเลื่อนการส่งมอบสินค้าเครื่องเก่าได้อีกเพียง 1 ครั้ง โดยลูกค้าสามารถแจ้งขอเลื่อนการส่งมอบสินค้าเครื่องเก่าผ่านทางเบอร์โทรศัพท์ที่ทางบริษัทผู้รับซื้อโทรไปยืนยันนัดหมายในครั้งแรก การเลื่อนการส่งมอบสินค้าเครื่องเก่าให้แก่บริษัทผู้รับซื้อ การนัดหมายรับสินค้าเก่าที่เลื่อนนี้ต้องอยู่ภายใน 5 วันทำการนับตั้งแต่ลูกค้าได้รับสินค้าเครื่องใหม่ หากผู้ขนส่งของบริษัทผู้รับซื้อไม่สามารถติดต่อลูกค้าได้ ทางบริษัทผู้รับซื้อจะทำการแจ้งกลับมายัง บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ทั้งนี้ บริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ขอสงวนสิทธิ์ในการยกเลิกคำสั่งซื้อและคืนเงินให้แก่ลูกค้า และถือว่าลูกค้าสละสิทธิการรับของสมนาคุณและสิทธิพิเศษทั้งหมด อีกทั้งบริษัท ไทยซัมซุง อิเลคโทรนิคส์ จำกัด ขอสงวนสิทธิ์ในการไม่ชดเชยให้ในทุกกรณี และหากลูกค้าต้องการสินค้า ลูกค้าจะต้องทำรายการสั่งซื้อเข้ามาใหม่ โดยถือว่าเป็นการสละสิทธิในส่วนของสมนาคุณหรือสิทธิพิเศษทั้งหมด
              - listitem: ในกรณีที่ลูกค้าทำการรับเครื่องใหม่พร้อมแลกเครื่องเก่าที่ Samsung Experience Store หรือ ศูนย์บริการ พนักงานผู้ตรวจสอบของบริษัทผู้ซื้อจะประเมินสภาพของสินค้าเครื่องเก่า หากสภาพของสินค้าเครื่องเก่าไม่ตรงตามสภาพที่ลูกค้าประเมินในระหว่างการสั่งซื้อ ลูกค้ามีทางเลือก ดังนี้
              - list:
                - listitem: ในกรณีที่ลูกค้ายังคงต้องการสินค้าเครื่องใหม่ตามโปรแกรมเก่าแลกใหม่ พนักงานขายอาจมีการเรียกเก็บเงินส่วนต่างระหว่างมูลค่าสินค้าเครื่องเก่าตามสภาพจริง ตามแนวทางปฏิบัติที่บริษัทผู้รับซื้อกำหนดในขณะส่งมอบกับมูลค่าเครื่องเก่าตามที่ลูกค้าประเมินในระหว่างการสั่งซื้อตามโปรโมชั่นเก่าแลกใหม่
                - listitem: ในกรณีที่ลูกค้ายังคงต้องการสินค้าเครื่องใหม่ตามโปรแกรมเก่าแลกใหม่ ลูกค้าสามารถเปลี่ยนสินค้าเก่าที่ได้นำเข้าโปรแกรมโดยนำโทรศัพท์มือถือหรือแท็บแล็ตอื่นมาเข้าร่วมโปรแกรมแทนได้ ซึ่งโทรศัพท์มือถือหรือแท็บเล็ตดังกล่าวจะต้องเป็นไปตามแนวทางปฏิบัติที่บริษัทผู้รับซื้อกำหนด
                - listitem: ในกรณีที่ลูกค้าไม่ต้องการสินค้าเครื่องใหม่ จะถือเป็นการยกเลิกคำสั่งซื้อสินค้าเครื่องใหม่ที่ลูกค้าซื้อจากโปรโมชั่นเก่าแลกใหม่ด้วย โดยกรณีที่คำสั่งซื้อถูกยกเลิกไม่ว่าจากกรณีใด ให้ถือว่าคำสั่งซื้อทั้งรายการ ซึ่งรวมถึงสิทธิประโยชน์ใดๆ ในคำสั่งซื้อนั้นจะถูกยกเลิกทั้งหมดด้วย
          - button "ย้อนกลับ"
          - button "ถัดไป" [disabled]
          - button "ปิด"
    `,
  }
}