pipeline {
    agent {
        label 'Ancile-UAT'
    }


    options {
        timestamps()
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
    }


    environment {
        REPO_URL = 'https://bitbucket.org/Indus_Net/ancilefrontend.git'
        SOURCE_BRANCH = 'pre-prod'
        DEPLOY_DIR = '/var/www/ancilefrontend'
        RELEASES_DIR = '/var/www/ancilefrontend-releases'
        ENV_FILE = '/home/ubuntu/Application/ancilefrontend/.env.uat'
        SITE_URL = 'https://uat.bm.truckerhire.ai/'
    }


    stages {
        stage('Checkout') {
            steps {
                deleteDir()


                git branch: "${SOURCE_BRANCH}",
                    credentialsId: 'bitbucket-ancile',
                    url: "${REPO_URL}"
            }
        }


        stage('Prepare UAT Environment') {
            steps {
                sh '''
                    set -eu


                    test -r "$ENV_FILE" || {
                        echo "ERROR: UAT environment file is missing or unreadable"
                        exit 1
                    }


                    cp "$ENV_FILE" .env.uat
                    chmod 600 .env.uat


                    echo "UAT environment file prepared"
                '''
            }
        }


        stage('Install Dependencies') {
            steps {
                sh '''
                    set -eu
                    node -v
                    npm -v
                    npm ci
                '''
            }
        }


        stage('Build UAT') {
            steps {
                sh 'npm run build:uat'
            }
        }


        stage('Validate Build') {
            steps {
                sh '''
                    set -eu


                    test -s dist/index.html || {
                        echo "ERROR: dist/index.html missing or empty"
                        exit 1
                    }


                    echo "Build validation successful"
                    find dist -maxdepth 2 -type f | head -50
                '''
            }
        }


        stage('Prepare Release') {
            steps {
                sh '''
                    set -eu


                    # Create a unique release outside the web root.
                    RELEASE_ID="$(date +%Y%m%d%H%M%S)-${BUILD_NUMBER}"
                    RELEASE_PATH="$RELEASES_DIR/$RELEASE_ID"


                    mkdir -p "$RELEASES_DIR"
                    mkdir "$RELEASE_PATH"
                    cp -a dist/. "$RELEASE_PATH"/


                    test -s "$RELEASE_PATH/index.html"


                    # Save the release path for the deployment stage.
                    printf '%s\\n' "$RELEASE_PATH" > release-path.txt


                    echo "Release prepared successfully"
                '''
            }
        }


        stage('Deploy') {
            steps {
                sh '''
                    set -eu


                    RELEASE_PATH="$(cat release-path.txt)"
                    TEMP_LINK="${DEPLOY_DIR}.next"
                    PREVIOUS_TARGET=""


                    # Do not alter the website unless it is configured
                    # to use a symlink to the active release.
                    if [ ! -L "$DEPLOY_DIR" ]; then
                        echo "ERROR: $DEPLOY_DIR is not a symlink."
                        echo "Deployment stopped without changing the website."
                        echo "Configure the nginx document root for atomic releases first."
                        exit 1
                    fi


                    PREVIOUS_TARGET="$(readlink -f "$DEPLOY_DIR")"


                    test -d "$PREVIOUS_TARGET" || {
                        echo "ERROR: Current release target is missing"
                        exit 1
                    }


                    test -s "$RELEASE_PATH/index.html" || {
                        echo "ERROR: New release is invalid"
                        exit 1
                    }


                    # Create the replacement symlink and switch atomically.
                    ln -s "$RELEASE_PATH" "$TEMP_LINK"
                    mv -Tf "$TEMP_LINK" "$DEPLOY_DIR"


                    # Verify the site after switching.
                    if ! curl -fsS --max-time 15 "$SITE_URL" -o /dev/null; then
                        echo "ERROR: Website verification failed"
                        ROLLBACK_LINK="${DEPLOY_DIR}.rollback"


                        rm -f "$ROLLBACK_LINK"
                        ln -s "$PREVIOUS_TARGET" "$ROLLBACK_LINK"
                        mv -Tf "$ROLLBACK_LINK" "$DEPLOY_DIR"


                        echo "Previous release restored"
                        exit 1
                    fi


                    echo "Deployment and HTTP verification successful"
                    echo "Active release: $RELEASE_PATH"
                '''
            }
        }
    }


    post {
        success {
            echo 'Ancile UAT deployment completed successfully.'
        }


        failure {
            echo 'Pipeline failed. Review Console Output.'
            echo 'Build failures do not modify the existing website.'
        }


        always {
            echo 'Pipeline execution finished.'
        }
    }
}